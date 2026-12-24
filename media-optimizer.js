(function () {
  'use strict';

  async function optimizeImage(file, options) {
    if (!file || !/^image\\/(?:jpeg|png|webp)$/i.test(file.type || '') ||
        typeof createImageBitmap !== 'function') return file;

    const settings = options || {};
    const maxDimension = Math.max(640, Number(settings.maxDimension) || 1920);
    const quality = Math.min(0.92, Math.max(0.65, Number(settings.quality) || 0.82));
    let bitmap;

    try {
      bitmap = await createImageBitmap(file);
      const longest = Math.max(bitmap.width, bitmap.height);
      const scale = Math.min(1, maxDimension / Math.max(1, longest));
      if (scale === 1 && file.size <= 350 * 1024) return file;

      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { alpha: true });
      if (!context) return file;
      context.drawImage(bitmap, 0, 0, width, height);

      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
      if (!blob || !blob.size || blob.size >= file.size) return file;

      const extension = blob.type === 'image/webp' ? '.webp' :
        blob.type === 'image/jpeg' ? '.jpg' : '.png';
      const baseName = String(file.name || 'image').replace(/\\.[^.]+$/, '') || 'image';
      return new File([blob], baseName + extension, {
        type: blob.type || 'image/png',
        lastModified: file.lastModified || Date.now()
      });
    } catch (error) {
      console.warn('[PRIME media] Image optimization skipped:', error);
      return file;
    } finally {
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();
    }
  }

  window.PrimeMediaOptimizer = Object.freeze({ optimizeImage: optimizeImage });
})();
