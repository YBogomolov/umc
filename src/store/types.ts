import { CollectionId, ImageId, MiniId } from '@/services/db';

export type TabId = 'frontal' | 'back' | 'base';

export const GEMINI_MODEL_IDS = [
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-image',
  'gemini-3.1-flash-lite-image',
  'gemini-3-pro-image',
  'gemini-2.5-flash-image',
] as const;

export type GeminiModel = (typeof GEMINI_MODEL_IDS)[number];

export const DEFAULT_GEMINI_MODEL: GeminiModel = 'gemini-2.5-flash-image';

export interface ModelSelectOption {
  readonly value: GeminiModel;
  readonly label: string;
}

export const GEMINI_MODELS: readonly ModelSelectOption[] = [
  { value: 'gemini-nano-banana-3', label: 'Nano Banana 3' },
  { value: 'gemini-nano-banana-2.1', label: 'Nano Banana 2.1' },
  { value: 'gemini-3.1-flash-image', label: 'Gemini 3.1 Flash (Nano Banana 2)' },
  { value: 'gemini-3.1-flash-lite-image', label: 'Gemini 3.1 Flash Lite (Nano Banana 2 Lite)' },
  { value: 'gemini-3-pro-image', label: 'Gemini 3 Pro (Nano Banana Pro)' },
  { value: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash (Nano Banana)' },
];

/** Preview model IDs that Google replaced with stable IDs. Saved minis and backups can contain them. */
const LEGACY_GEMINI_MODELS: Readonly<Record<string, GeminiModel>> = {
  'gemini-3.1-flash-image-preview': 'gemini-3.1-flash-image',
  'gemini-3-pro-image-preview': 'gemini-3-pro-image',
};

const isGeminiModel = (value: string): value is GeminiModel => GEMINI_MODEL_IDS.some((id) => id === value);

/** Converts a stored model ID to a current one. Unknown IDs become the default model. */
export const toGeminiModel = (value: string): GeminiModel =>
  isGeminiModel(value) ? value : (LEGACY_GEMINI_MODELS[value] ?? DEFAULT_GEMINI_MODEL);

export interface GeneratedImage {
  readonly id: ImageId;
  readonly dataUrl: string;
  readonly prompt: string;
  readonly timestamp: number;
}

export interface TabState {
  readonly images: GeneratedImage[];
  readonly selectedImageId: ImageId | null;
  readonly isGenerating: boolean;
}

export interface Collection {
  readonly id: CollectionId;
  readonly name: string;
  readonly description: string;
  readonly stylePrompt: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface MiniatureMeta {
  readonly id: MiniId;
  readonly collectionId: CollectionId;
  readonly name: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly frontalThumbDataUrl: string | null;
}

export interface CloudStorageState {
  readonly isAuthenticated: boolean;
  readonly userEmail: string | null;
  readonly lastSyncAt: string | null;
  readonly isLoading: boolean;
  readonly error: string | null;
}

export interface AppState {
  readonly isLoading: boolean;
  readonly apiKey: string | null;
  readonly activeTab: TabId;
  readonly frontal: TabState;
  readonly back: TabState;
  readonly base: TabState;

  // Mini state
  readonly currentMiniId: MiniId | null;
  readonly currentCollectionId: CollectionId | null;
  readonly miniatures: MiniatureMeta[];
  readonly collections: Collection[];
  readonly geminiModel: GeminiModel;

  // Actions
  setIsLoading: (isLoading: boolean) => void;
  setApiKey: (key: string) => void;
  setActiveTab: (tab: TabId) => void;
  addImage: (tab: TabId, image: GeneratedImage) => void;
  selectImage: (tab: TabId, imageId: ImageId) => void;
  deleteImage: (tab: TabId, imageId: ImageId) => Promise<void>;
  flipImage: (tab: TabId, imageId: ImageId) => Promise<void>;
  setGenerating: (tab: TabId, isGenerating: boolean) => void;
  getSelectedImage: (tab: TabId) => GeneratedImage | null;

  // Model actions
  setGeminiModel: (model: GeminiModel) => void;

  // Mini actions
  setMinis: (minis: MiniatureMeta[]) => void;
  loadMini: (miniId: MiniId) => Promise<void>;
  newMini: (collectionId?: CollectionId) => void;
  deleteMiniById: (miniId: MiniId) => Promise<void>;
  renameMini: (miniId: MiniId, name: string) => Promise<void>;
  updateMiniName: (miniId: MiniId, name: string) => Promise<void>;

  // Collection actions
  setCollections: (collections: Collection[]) => void;
  createCollection: (name: string, description: string, stylePrompt: string) => Promise<void>;
  updateCollection: (
    collectionId: CollectionId,
    updates: { name?: string; description?: string; stylePrompt?: string },
  ) => Promise<void>;
  deleteCollection: (collectionId: CollectionId) => Promise<void>;
  moveMiniToCollection: (miniId: MiniId, collectionId: CollectionId) => Promise<void>;
  createNewMiniature: (collectionId: CollectionId) => void;

  // Cloud Storage actions
  readonly cloudStorage: CloudStorageState;
  setCloudAuth: (isAuthenticated: boolean, userEmail: string | null) => void;
  setCloudLastSync: (timestamp: string | null) => void;
  setCloudLoading: (isLoading: boolean) => void;
  setCloudError: (error: string | null) => void;
  disconnectCloud: () => void;
}
