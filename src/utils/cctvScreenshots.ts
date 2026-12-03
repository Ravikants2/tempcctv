import type { TCCenterCCTVScreenshot } from '../types';

const MAX_SOURCE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_COMPRESSED_SIZE_BYTES = 750 * 1024;

export async function compressCCTVScreenshot(file: File): Promise<TCCenterCCTVScreenshot> {
  if (!['image/jpeg', 'image/png'].includes(file.type)) {
    throw new Error('Screenshots must be JPG or PNG images.');
  }
  if (file.size > MAX_SOURCE_SIZE_BYTES) {
    throw new Error('Each screenshot must be 10 MB or smaller before compression.');
  }
  if (typeof createImageBitmap !== 'function') {
    throw new Error('This browser cannot process screenshot images.');
  }

  const image = await createImageBitmap(file);
  try {
    const attempts = [
      { maxDimension: 1600, quality: 0.78 },
      { maxDimension: 1200, quality: 0.68 },
      { maxDimension: 900, quality: 0.58 },
    ];

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.maxDimension / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not prepare the screenshot for upload.');

      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const compressed = await new Promise<Blob | null>(resolve =>
        canvas.toBlob(resolve, 'image/jpeg', attempt.quality)
      );
      if (!compressed) throw new Error('Could not compress the screenshot.');
      if (compressed.size > MAX_COMPRESSED_SIZE_BYTES) continue;

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Could not read the compressed screenshot.'));
        reader.onerror = () => reject(new Error('Could not read the compressed screenshot.'));
        reader.readAsDataURL(compressed);
      });

      return { name: file.name, mimeType: compressed.type, dataUrl };
    }

    throw new Error('Screenshot could not be compressed below 750 KB. Crop it and try again.');
  } finally {
    image.close();
  }
}
