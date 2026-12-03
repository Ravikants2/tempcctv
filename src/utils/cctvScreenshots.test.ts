import { afterEach, describe, expect, it, vi } from 'vitest';
import { compressCCTVScreenshot } from './cctvScreenshots';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('compressCCTVScreenshot', () => {
  it('rejects unsupported image types and source files above 10 MB', async () => {
    await expect(compressCCTVScreenshot(new File(['image'], 'photo.gif', { type: 'image/gif' })))
      .rejects.toThrow('Screenshots must be JPG or PNG images.');

    const oversizedFile = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'photo.jpg', { type: 'image/jpeg' });
    await expect(compressCCTVScreenshot(oversizedFile))
      .rejects.toThrow('Each screenshot must be 10 MB or smaller before compression.');
  });

  it('converts an accepted image to a compressed JPEG data URL and releases the bitmap', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 1200, height: 800, close }));
    const context = {
      fillStyle: '',
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => {
      callback(new Blob(['compressed'], { type: 'image/jpeg' }));
    });

    const result = await compressCCTVScreenshot(new File(['image'], 'evidence.png', { type: 'image/png' }));

    expect(result).toMatchObject({
      name: 'evidence.png',
      mimeType: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,Y29tcHJlc3NlZA==',
    });
    expect(close).toHaveBeenCalledOnce();
    expect(context.drawImage).toHaveBeenCalledOnce();
  });
});
