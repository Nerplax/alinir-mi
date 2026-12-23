import { createContext, useContext, useEffect, useState } from 'react';
import { Platform, type ImageSourcePropType } from 'react-native';
import type { ImageSource } from 'expo-image';
import { imageAddress } from './connection';

export const MediaSession = createContext('');

// Bounded LRU web blob cache so scrolling across cards/tabs never re-downloads protected images.
const MAX_WEB_BLOB_CACHE = 120;
const webBlobCache = new Map<string, string>();
const webInflight = new Map<string, Promise<string | undefined>>();

function webCacheKey(token: string, path: string) {
  return `${token.slice(-12)}:${path}`;
}

function rememberWebBlob(key: string, uri: string) {
  if (webBlobCache.has(key)) webBlobCache.delete(key);
  webBlobCache.set(key, uri);
  while (webBlobCache.size > MAX_WEB_BLOB_CACHE) {
    const oldest = webBlobCache.entries().next().value;
    if (!oldest) break;
    webBlobCache.delete(oldest[0]);
    try {
      URL.revokeObjectURL(oldest[1]);
    } catch {
      /* ignore revoke error */
    }
  }
}

async function fetchWebBlob(token: string, path: string): Promise<string | undefined> {
  const key = webCacheKey(token, path);
  const existing = webBlobCache.get(key);
  if (existing) {
    rememberWebBlob(key, existing);
    return existing;
  }
  const pending = webInflight.get(key);
  if (pending) return pending;

  const task = (async () => {
    try {
      let response: Response;
      try {
        response = await fetch(imageAddress(path), {
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        const sep = path.includes('?') ? '&' : '?';
        response = await fetch(imageAddress(path + sep + 'proxy=1'), {
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      if (!response.ok) return undefined;
      const blob = await response.blob();
      const uri = URL.createObjectURL(blob);
      rememberWebBlob(key, uri);
      return uri;
    } catch {
      return undefined;
    } finally {
      webInflight.delete(key);
    }
  })();

  webInflight.set(key, task);
  return task;
}

export function usePhotoSource(path?: string): ImageSourcePropType | undefined {
  const token = useContext(MediaSession);
  const protectedPhoto = Boolean(path && (path.startsWith('/media/') || path.startsWith('/demo-photo/')));
  const cacheKey = path && token && protectedPhoto ? webCacheKey(token, path) : '';
  const [local, setLocal] = useState<{ key: string; uri: string } | undefined>(() => {
    if (Platform.OS !== 'web' || !cacheKey) return undefined;
    const hit = webBlobCache.get(cacheKey);
    return hit ? { key: cacheKey, uri: hit } : undefined;
  });

  useEffect(() => {
    if (Platform.OS !== 'web' || !path || !protectedPhoto || !token) return;
    const key = webCacheKey(token, path);
    const hit = webBlobCache.get(key);
    if (hit) {
      setLocal({ key, uri: hit });
      return;
    }
    let active = true;
    void fetchWebBlob(token, path).then(uri => {
      if (active && uri) setLocal({ key, uri });
    });
    return () => {
      active = false;
    };
  }, [path, protectedPhoto, token]);

  if (!path) return undefined;
  if (!protectedPhoto) return { uri: imageAddress(path) };
  if (!token) return undefined;
  if (Platform.OS !== 'web') return { uri: imageAddress(path), headers: { Authorization: `Bearer ${token}` } };
  const resolved = webBlobCache.get(cacheKey) ?? (local?.key === cacheKey ? local.uri : undefined);
  return resolved ? { uri: resolved } : undefined;
}

export function useExpoImageSource(path?: string): ImageSource | undefined {
  const source = usePhotoSource(path);
  return source as ImageSource | undefined;
}
