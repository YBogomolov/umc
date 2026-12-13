import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

import { generateMiniName } from '@/lib/nameGenerator';
import type { Opaque } from '@/lib/types';
import type { TabId } from '@/store/types';

// --- Schema ---

export type CollectionId = Opaque<string, 'CollectionId'>;

export type MiniId = Opaque<string, 'MiniId'>;

export type ImageId = Opaque<string, 'ImageId'>;

export interface Collection {
  readonly id: CollectionId;
  readonly name: string;
  readonly description: string;
  readonly stylePrompt: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface MiniWithImages extends MiniRecord {
  readonly frontImageDataUrl: string;
  readonly backImageDataUrl: string;
}

export interface CollectionWithMinis extends Collection {
  readonly minis: readonly MiniWithImages[];
}

export interface MiniRecord {
  readonly id: MiniId;
  readonly collectionId: CollectionId;
  readonly name: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly frontalThumbDataUrl: string | null;
  readonly selectedImages: Record<TabId, ImageId | null>;
  /** Raw stored ID. Old records can contain retired IDs. Read it with `toGeminiModel`. */
  readonly geminiModel: string;
}

export interface ImageRecord {
  readonly id: ImageId;
  // TODO: should be renamed to 'miniId'
  readonly sessionId: MiniId;
  readonly tab: TabId;
  readonly blob: Blob;
  readonly prompt: string;
  readonly timestamp: number;
}

interface UmcDB extends DBSchema {
  readonly collections: {
    readonly key: string;
    readonly value: Collection;
  };
  // TODO: should be renamed to 'minis'
  readonly sessions: {
    readonly key: string;
    readonly value: MiniRecord;
  };
  readonly images: {
    readonly key: string;
    readonly value: ImageRecord;
    // TODO: should be renamed to 'by-mini'
    readonly indexes: { 'by-session': string };
  };
}

const DB_NAME = 'umc-db';
const DB_VERSION = 4;

// Simple ID generator for migration
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
const generateId = <S extends CollectionId | MiniId | ImageId>(): S =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 11)}` as S;

// Export for use in other modules
export { generateId };

// --- Migration ---

let migrationCompleted = false;

export const runMigration = async (): Promise<void> => {
  if (migrationCompleted) return;

  const db = await getDB();

  // Check if we have any collections
  const collections = await db.getAll('collections');

  // Migrate existing collections to v3 (add description field)
  for (const collection of collections) {
    const coll = collection as Collection & { description?: string; stylePrompt?: string };
    if (coll.description === undefined || coll.stylePrompt === undefined) {
      await db.put('collections', {
        ...coll,
        description: coll.description ?? '',
        stylePrompt: coll.stylePrompt ?? '',
      });
    }
  }

  if (collections.length === 0) {
    // Create default collection
    const defaultCollectionId = generateId<CollectionId>();
    const defaultCollection: Collection = {
      id: defaultCollectionId,
      name: 'Example collection',
      description: '',
      stylePrompt: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await db.put('collections', defaultCollection);

    // Migrate all existing minis
    const allMinis = await db.getAll('sessions');
    for (const mini of allMinis) {
      await db.put('sessions', {
        ...mini,
        collectionId: defaultCollectionId,
        name: mini.name === 'Untitled' ? generateMiniName() : mini.name,
      });
    }
  }

  migrationCompleted = true;
};

let dbInstance: IDBPDatabase<UmcDB> | null = null;

const getDB = async (): Promise<IDBPDatabase<UmcDB>> => {
  if (dbInstance) return dbInstance;

  dbInstance = await openDB<UmcDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      // Version 0->1: Initial setup
      if (oldVersion < 1) {
        db.createObjectStore('sessions', { keyPath: 'id' });
        const imageStore = db.createObjectStore('images', { keyPath: 'id' });
        imageStore.createIndex('by-session', 'sessionId');
      }

      // Version 1->2: Collections schema setup
      if (oldVersion < 2) {
        // Create collections store
        db.createObjectStore('collections', { keyPath: 'id' });
      }

      // Version 2->3: Add description field to collections
      if (oldVersion < 3) {
        // Migration handled in runMigration after DB is ready
      }

      db.close();
    },
  });

  return dbInstance;
};

// --- Thumbnail ---

const THUMB_MAX_SIZE = 64;

export const generateThumbnail = (dataUrl: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = (): void => {
      reject(new Error('Failed to load image for thumbnail'));
    };
    img.onload = (): void => {
      // Use decode() to ensure image is fully decoded before drawing to canvas
      img
        .decode()
        .then(() => {
          const canvas = document.createElement('canvas');
          const ratio = Math.min(THUMB_MAX_SIZE / img.width, THUMB_MAX_SIZE / img.height);
          canvas.width = Math.round(img.width * ratio);
          canvas.height = Math.round(img.height * ratio);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Could not get canvas context'));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.7));
        })
        .catch((err: unknown) => {
          reject(err instanceof Error ? err : new Error('Failed to decode image'));
        });
    };
    img.src = dataUrl;
  });
};

// --- Blob <-> DataUrl ---

export const dataUrlToBlob = (dataUrl: string): Blob => {
  const [header, data] = dataUrl.split(',');
  const mimeMatch = /:(.*?);/.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(data);
  const array = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    array[i] = binary.charCodeAt(i);
  }
  return new Blob([array], { type: mime });
};

export const blobToDataUrl = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = (): void => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('FileReader did not return a string'));
      }
    };
    reader.onerror = (): void => {
      reject(new Error('FileReader error'));
    };
    reader.readAsDataURL(blob);
  });
};

// --- Collection CRUD ---

export const listCollections = async (): Promise<Collection[]> => {
  const db = await getDB();
  const all = await db.getAll('collections');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
};

export const listCollectionsWithImages = async (collectionIds: CollectionId[]): Promise<CollectionWithMinis[]> => {
  const db = await getDB();

  const all = await Promise.all(collectionIds.map((id) => db.get('collections', id)));

  const allWithMinis = await Promise.all(
    all.filter(Boolean).map<Promise<CollectionWithMinis>>(async (coll) => {
      const collMinis = await getMinisByCollection(coll.id);

      const miniWithImages = await Promise.all(
        collMinis.map<Promise<MiniWithImages | null>>(async (mini) => {
          const frontImage = mini.selectedImages.frontal ? await getImage(mini.selectedImages.frontal) : undefined;

          if (!frontImage) return null;
          const frontImageDataUrl = await blobToDataUrl(frontImage.blob);

          const backImage = mini.selectedImages.back ? await getImage(mini.selectedImages.back) : undefined;
          const backImageDataUrl = backImage?.blob
            ? await blobToDataUrl(backImage.blob)
            : await flipImageHorizontally(await blobToDataUrl(frontImage.blob));

          return { ...mini, frontImageDataUrl, backImageDataUrl };
        }),
      );

      return { ...coll, minis: miniWithImages.filter(Boolean) };
    }),
  );

  return allWithMinis;
};

export const getCollection = async (id: CollectionId): Promise<Collection | undefined> => {
  const db = await getDB();
  return db.get('collections', id);
};

export const saveCollection = async (collection: Collection): Promise<void> => {
  const db = await getDB();
  await db.put('collections', collection);
};

export const deleteCollection = async (id: CollectionId): Promise<void> => {
  const db = await getDB();
  await db.delete('collections', id);
};

export const getMinisByCollection = async (collectionId: CollectionId): Promise<MiniRecord[]> => {
  const db = await getDB();
  const all = await db.getAll('sessions');
  return all.filter((mini) => mini.collectionId === collectionId).sort((a, b) => b.updatedAt - a.updatedAt);
};

// --- Mini CRUD ---

export const listMinis = async (): Promise<MiniRecord[]> => {
  const db = await getDB();
  const all = await db.getAll('sessions');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
};

export const getMini = async (id: MiniId): Promise<MiniRecord | undefined> => {
  const db = await getDB();
  return db.get('sessions', id);
};

export const saveMini = async (mini: MiniRecord): Promise<void> => {
  const db = await getDB();
  await db.put('sessions', mini);
};

export const deleteMini = async (id: MiniId): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(['sessions', 'images'], 'readwrite');
  await tx.objectStore('sessions').delete(id);

  const imageStore = tx.objectStore('images');
  const index = imageStore.index('by-session');
  let cursor = await index.openCursor(id);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }

  await tx.done;
};

// --- Image CRUD ---

export const saveImage = async (record: ImageRecord): Promise<void> => {
  const db = await getDB();
  await db.put('images', record);
};

export const getImage = async (id: ImageId): Promise<ImageRecord | undefined> => {
  const db = await getDB();
  return db.get('images', id);
};

export const loadImagesByMini = async (miniId: MiniId): Promise<ImageRecord[]> => {
  const db = await getDB();
  return db.getAllFromIndex('images', 'by-session', miniId);
};

export const deleteImage = async (imageId: ImageId): Promise<void> => {
  const db = await getDB();
  await db.delete('images', imageId);
};

export const updateImage = async (imageId: ImageId, updates: Partial<Pick<ImageRecord, 'blob'>>): Promise<void> => {
  const db = await getDB();
  const existing = await db.get('images', imageId);
  if (!existing) return;
  await db.put('images', { ...existing, ...updates });
};

export const flipImageHorizontally = async (dataUrl: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = (): void => reject(new Error('Failed to load image'));
    img.onload = (): void => {
      img
        .decode()
        .then(() => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Could not get canvas context'));
            return;
          }
          ctx.translate(img.width, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(img, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        })
        .catch((err: unknown) => reject(err instanceof Error ? err : new Error('Failed to decode image')));
    };
    img.src = dataUrl;
  });
};

export const listAllImages = async (): Promise<ImageRecord[]> => {
  const db = await getDB();
  return db.getAll('images');
};

export const clearAllData = async (): Promise<void> => {
  const db = await getDB();
  const tx = db.transaction(['collections', 'sessions', 'images'], 'readwrite');
  await tx.objectStore('collections').clear();
  await tx.objectStore('sessions').clear();
  await tx.objectStore('images').clear();
  await tx.done;
};
