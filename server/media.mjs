import sharp from 'sharp';
import { ApiError } from './accounts.mjs';
import { photoLimit } from '../shared/model.ts';

export const maxPhotoBytes = 6 * 1024 * 1024;
export const UPLOAD_TOKEN_RE = /^upload:[0-9a-f-]{36}$/i;

export async function preparePhotoBuffer(bytes) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxPhotoBytes) {
    throw new ApiError('En fazla 6 MB boyutunda bir fotoğraf seç.');
  }
  const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  const webp = bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (!jpeg && !png && !webp) throw new ApiError('JPEG, PNG veya WebP fotoğraf seç.');
  try {
    return await sharp(bytes, { limitInputPixels: 64_000_000, failOn: 'warning' })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 84 })
      .toBuffer();
  } catch {
    throw new ApiError('Fotoğraf okunamadı. Başka bir fotoğraf seç.');
  }
}

export async function preparePhotos(list, legacy) {
  if (list !== undefined && (!Array.isArray(list) || list.length > photoLimit || list.some(item => !item))) {
    throw new ApiError('En fazla 6 fotoğraf ekleyebilirsin.');
  }
  const photos = [];
  for (const item of list ?? (legacy === undefined || legacy === '' ? [] : [legacy])) {
    photos.push(await preparePhoto(item));
  }
  return photos;
}

export async function preparePhoto(raw) {
  if (raw === undefined || raw === '') return undefined;
  if (
    typeof raw !== 'string' ||
    raw.length > Math.ceil(maxPhotoBytes / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)
  ) {
    throw new ApiError('En fazla 6 MB boyutunda bir fotoğraf seç.');
  }
  return preparePhotoBuffer(Buffer.from(raw, 'base64'));
}

export const demoPhotos = new Map(
  Object.entries({
    'studio-anc': 'studio-anc.png',
    'metro-backpack': 'metro-backpack.jpg',
    'brew-mini': 'brew-mini.jpg',
    'ink-line': 'ink-line.jpg',
    'vista-14': 'vista-14.jpg',
    'trail-2': 'trail-2.jpg',
  }),
);
