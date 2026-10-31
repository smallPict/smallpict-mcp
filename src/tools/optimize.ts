import { z } from 'zod';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PermissionDeniedError, type CompressionMode } from '@smallpict/sdk';
import { getSmallPictClient } from '../client.js';
import { capacityErrorResult } from './capacity-error.js';

export const optimizeSchema = {
  filePath: z.string().describe('Local file path or remote image URL (http/https) to optimize'),
  format: z.enum(['webp', 'avif', 'auto']).default('webp').describe('Target image format (webp, avif, or auto)'),
  mode: z
    .enum(['lossy', 'extreme', 'lossless', 'auto'])
    .optional()
    .describe("Compression mode: 'lossy' (default), 'extreme' (smallest files), 'lossless' (pixel-perfect) or 'auto' (the server picks the quality per image from a visual score; ignores quality). The server checks the mode against your plan."),
  quality: z
    .number()
    .min(1)
    .max(100)
    .optional()
    .describe('Compression quality (1-100). Leave it out and the server picks the default for the mode (lossy 80, extreme a default per output format). The server applies the minimum quality of each mode, so the quality used can be higher; the result reports it.'),
  maxDimension: z.number().positive().optional().describe('Optional maximum bounding dimension (longest edge) in pixels for image downscaling'),
  maxWidth: z.number().positive().optional().describe('Optional maximum width in pixels for image resizing'),
  maxHeight: z.number().positive().optional().describe('Optional maximum height in pixels for image resizing'),
  lossless: z
    .boolean()
    .optional()
    .describe("Deprecated: use mode: 'lossless'. true is treated as mode 'lossless' when mode is not set; it cannot be combined with another mode."),
  outputPath: z.string().optional().describe('Optional local path where the optimized image should be saved'),
  folder: z
    .string()
    .optional()
    .describe("Optional upload folder for the optimized file, e.g. 'blog/2026': 1-3 segments of a-z, 0-9, '-' or '_' separated by '/'. The server lower-cases it; a folder can later be purged with smallpict_purge_cdn_cache."),
};

/** Resolves the mode to send from `mode` and the deprecated `lossless` flag. */
export function resolveMode(mode?: CompressionMode, lossless?: boolean): CompressionMode {
  if (lossless && mode && mode !== 'lossless') {
    throw new Error(`lossless: true contradicts mode: '${mode}'. Remove lossless and use mode only.`);
  }
  return mode ?? (lossless ? 'lossless' : 'lossy');
}

function detectMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.avif':
      return 'image/avif';
    case '.gif':
      return 'image/gif';
    case '.jpg':
    case '.jpeg':
    default:
      return 'image/jpeg';
  }
}

export async function handleOptimize(args: {
  filePath: string;
  format?: 'webp' | 'avif' | 'auto';
  quality?: number;
  maxDimension?: number;
  maxWidth?: number;
  maxHeight?: number;
  mode?: CompressionMode;
  lossless?: boolean;
  outputPath?: string;
  folder?: string;
}) {
  const mode = resolveMode(args.mode, args.lossless);
  const client = getSmallPictClient();
  const format = args.format || 'webp';
  const quality = args.quality;

  console.error(
    `[smallpict-mcp] Optimizing image: ${args.filePath} -> ${format} (mode=${mode}, q=${quality ?? 'server default'}${args.maxDimension ? `, maxDim=${args.maxDimension}` : ''})`
  );

  let isRemote = args.filePath.startsWith('http://') || args.filePath.startsWith('https://');
  let source: string | Uint8Array;
  let filename = path.basename(args.filePath);
  let mimeType = detectMimeType(args.filePath);

  if (isRemote) {
    source = args.filePath;
  } else {
    const resolvedPath = path.resolve(process.cwd(), args.filePath);
    const fileBuffer = await fs.readFile(resolvedPath);
    source = new Uint8Array(fileBuffer);
    filename = path.basename(resolvedPath);
    mimeType = detectMimeType(resolvedPath);
  }

  let result;
  try {
    result = await client.optimize(source, {
      filename,
      mimeType,
      format,
      mode,
      quality,
      maxWidth: args.maxWidth,
      maxHeight: args.maxHeight,
      maxDimension: args.maxDimension,
      folder: args.folder,
    });
  } catch (err) {
    const allowed = err instanceof PermissionDeniedError ? err.details?.allowed_modes : undefined;
    if (Array.isArray(allowed)) {
      return {
        isError: true,
        content: [
          {
            type: 'text' as const,
            text: `Mode \`${mode}\` is not included in your SmallPict plan. Allowed modes: ${allowed.map((m) => `\`${m}\``).join(', ')}. Use an allowed mode, or upgrade the plan from the SmallPict dashboard.`,
          },
        ],
      };
    }
    const capacity = capacityErrorResult(err);
    if (capacity) return capacity;
    throw err;
  }

  // mode_applied / quality_applied come only from the job status, and only once the encoder ran.
  let modeApplied: string | undefined;
  let qualityApplied: number | undefined;
  if (result.jobId !== 'sync' && result.jobId !== 'fallback-passthrough') {
    try {
      const status = await client.getJobStatus(result.jobId);
      modeApplied = status.modeApplied;
      qualityApplied = status.qualityApplied;
    } catch {
      // Status is informational; the optimization itself succeeded.
    }
  }

  let savedMessage = '';
  if (args.outputPath && result.url) {
    const targetPath = path.resolve(process.cwd(), args.outputPath);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    
    console.error(`[smallpict-mcp] Downloading optimized image from ${result.url} to ${targetPath}`);
    const res = await fetch(result.url);
    if (!res.ok) {
      throw new Error(`Failed to download optimized asset from ${result.url}: ${res.statusText}`);
    }
    const arrayBuffer = await res.arrayBuffer();
    await fs.writeFile(targetPath, Buffer.from(arrayBuffer));
    savedMessage = `\n- **Saved to**: \`${targetPath}\``;
  }

  const formattedOriginal = (result.originalSize / 1024).toFixed(1) + ' KB';
  const formattedCompressed = (result.compressedSize / 1024).toFixed(1) + ' KB';

  return {
    content: [
      {
        type: 'text' as const,
        text: `### ✅ SmallPict Image Optimization Succeeded
- **File**: \`${filename}\`
- **Output Format**: \`${result.format}\`
- **Mode Applied**: ${modeApplied ? `\`${modeApplied}\`` : 'not reported yet'}
- **Quality Applied**: ${qualityApplied != null ? `\`${qualityApplied}\`` : 'not reported yet'}${args.maxDimension ? `\n- **Max Dimension Constraint**: \`${args.maxDimension}px\`` : ''}
- **Original Size**: ${formattedOriginal}
- **Optimized Size**: ${formattedCompressed}
- **Bandwidth Savings**: **-${result.savingsPercentage}%** (${((result.bytesSaved) / 1024).toFixed(1)} KB saved)
- **Folder**: ${result.folder ? `\`${result.folder}\`` : 'none'}
- **Job ID**: \`${result.jobId}\`
- **CDN Delivery URL**: ${result.url || 'N/A'}${savedMessage}
`,
      },
    ],
  };
}
