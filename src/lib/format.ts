export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSec < 60) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return 'yesterday';
  return `${diffDays} days ago`;
}

export function formatShortRelative(isoDate: string): string {
  const rel = formatRelativeTime(isoDate);
  if (rel.endsWith('h ago')) {
    const hrs = Number.parseInt(rel, 10);
    if (hrs >= 12) return 'earlier today';
    return rel;
  }
  return rel;
}

export function formatExactTimestamp(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return isoDate;
  }
}

export function formatDistanceKm(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function getTierMeta(tier: 'passable' | 'caution' | 'blocked'): {
  label: string;
  stroke: string;
  dashArray?: string;
  textClass: string;
  surfaceClass: string;
  borderClass: string;
} {
  if (tier === 'passable') {
    return {
      label: 'Passable',
      stroke: '#15803D',
      textClass: 'text-emerald-800',
      surfaceClass: 'bg-emerald-50',
      borderClass: 'border-emerald-200',
    };
  }
  if (tier === 'caution') {
    return {
      label: 'Caution',
      stroke: '#B45309',
      dashArray: '10, 7',
      textClass: 'text-amber-800',
      surfaceClass: 'bg-amber-50',
      borderClass: 'border-amber-200',
    };
  }
  return {
    label: 'Blocked',
    stroke: '#B91C1C',
    dashArray: '4, 7',
    textClass: 'text-red-800',
    surfaceClass: 'bg-red-50',
    borderClass: 'border-red-200',
  };
}

/**
 * Downscales an uploaded photo on the client so Gemini analysis is fast
 * and localStorage persistence stays well under browser limits.
 */
export function compressImageFile(file: File, maxDim = 1024, quality = 0.82): Promise<{
  dataUrl: string;
  mimeType: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: result, mimeType: file.type || 'image/jpeg' });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const mimeType = 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, quality);
        resolve({ dataUrl, mimeType });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
