import {
  useCallback,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type InputHTMLAttributes,
  type RefObject,
} from 'react';

export interface FileMetadata {
  name: string;
  size: number;
  type: string;
  url: string;
  id: string;
}

export interface FileWithPreview {
  file: File | FileMetadata;
  id: string;
  preview?: string;
}

export interface FileUploadOptions {
  maxFiles?: number;
  maxSize?: number;
  accept?: string;
  multiple?: boolean;
  onFilesChange?: (files: FileWithPreview[]) => void;
  onFilesAdded?: (addedFiles: FileWithPreview[]) => void;
}

export interface FileUploadState {
  files: FileWithPreview[];
  isDragging: boolean;
  errors: string[];
}

export interface FileUploadActions {
  addFiles: (files: FileList | File[]) => void;
  removeFile: (id: string) => void;
  clearFiles: () => void;
  clearErrors: () => void;
  handleDragEnter: (e: DragEvent<HTMLElement>) => void;
  handleDragLeave: (e: DragEvent<HTMLElement>) => void;
  handleDragOver: (e: DragEvent<HTMLElement>) => void;
  handleDrop: (e: DragEvent<HTMLElement>) => void;
  handleFileChange: (e: ChangeEvent<HTMLInputElement>) => void;
  openFileDialog: () => void;
  getInputProps: (
    props?: InputHTMLAttributes<HTMLInputElement>,
  ) => InputHTMLAttributes<HTMLInputElement> & { ref: RefObject<HTMLInputElement | null> };
}

export const formatBytes = (bytes: number, decimals = 2): string => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${Number.parseFloat((bytes / k ** i).toFixed(dm))} ${sizes[i] ?? 'Bytes'}`;
};

export function useFileUpload(
  options: FileUploadOptions = {},
): [FileUploadState, FileUploadActions] {
  const {
    maxFiles = Infinity,
    maxSize = Infinity,
    accept = '*',
    multiple = false,
    onFilesChange,
    onFilesAdded,
  } = options;

  const [state, setState] = useState<FileUploadState>({
    files: [],
    isDragging: false,
    errors: [],
  });
  const filesRef = useRef<FileWithPreview[]>(state.files);
  filesRef.current = state.files;

  const inputRef = useRef<HTMLInputElement | null>(null);

  const validateFile = useCallback(
    (file: File): string | null => {
      if (file.size > maxSize) {
        return `Ukuran berkas "${file.name}" melebihi batas maksimal ${formatBytes(maxSize)}.`;
      }

      if (accept && accept !== '*') {
        const acceptedTypes = accept.split(',').map((t) => t.trim().toLowerCase());
        const fileType = (file.type || '').toLowerCase();
        const fileExt = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;

        const isAccepted = acceptedTypes.some((type) => {
          if (type.startsWith('.')) return fileExt === type;
          if (type.endsWith('/*')) return fileType.startsWith(type.slice(0, -1));
          return fileType === type;
        });

        if (!isAccepted) {
          return `Format berkas "${file.name}" tidak didukung (${accept}).`;
        }
      }

      return null;
    },
    [accept, maxSize],
  );

  const createPreview = useCallback((file: File): string | undefined => {
    if (file.type.startsWith('image/')) {
      return URL.createObjectURL(file);
    }
    return undefined;
  }, []);

  const clearFiles = useCallback(() => {
    const prevFiles = filesRef.current;
    for (const f of prevFiles) {
      if (f.preview && f.file instanceof File && f.file.type.startsWith('image/')) {
        URL.revokeObjectURL(f.preview);
      }
    }
    if (inputRef.current) inputRef.current.value = '';
    filesRef.current = [];
    setState((prev) => ({ ...prev, files: [], errors: [] }));
    onFilesChange?.([]);
  }, [onFilesChange]);

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      const errors: string[] = [];
      const validFiles: FileWithPreview[] = [];

      const candidates = multiple ? list : list.slice(0, 1);

      for (const file of candidates) {
        const err = validateFile(file);
        if (err) {
          errors.push(err);
          continue;
        }
        validFiles.push({
          file,
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          preview: createPreview(file),
        });
      }

      if (validFiles.length > 0) {
        onFilesAdded?.(validFiles);
        const prevFiles = filesRef.current;
        if (!multiple) {
          for (const old of prevFiles) {
            if (old.preview && old.file instanceof File && old.file.type.startsWith('image/')) {
              URL.revokeObjectURL(old.preview);
            }
          }
        }
        const combined = multiple ? [...prevFiles, ...validFiles].slice(0, maxFiles) : validFiles;
        filesRef.current = combined;
        setState((prev) => ({ ...prev, errors, files: combined }));
        onFilesChange?.(combined);
      } else if (errors.length > 0) {
        setState((prev) => ({ ...prev, errors }));
      }

      if (inputRef.current) inputRef.current.value = '';
    },
    [createPreview, maxFiles, multiple, onFilesAdded, onFilesChange, validateFile],
  );

  const removeFile = useCallback(
    (id: string) => {
      const prevFiles = filesRef.current;
      const target = prevFiles.find((f) => f.id === id);
      if (target?.preview && target.file instanceof File && target.file.type.startsWith('image/')) {
        URL.revokeObjectURL(target.preview);
      }
      const next = prevFiles.filter((f) => f.id !== id);
      filesRef.current = next;
      setState((prev) => ({ ...prev, errors: [], files: next }));
      onFilesChange?.(next);
    },
    [onFilesChange],
  );

  const clearErrors = useCallback(() => {
    setState((prev) => ({ ...prev, errors: [] }));
  }, []);

  const handleDragEnter = useCallback((e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setState((prev) => ({ ...prev, isDragging: true }));
  }, []);

  const handleDragLeave = useCallback((e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setState((prev) => ({ ...prev, isDragging: false }));
  }, []);

  const handleDragOver = useCallback((e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setState((prev) => ({ ...prev, isDragging: false }));
      if (inputRef.current?.disabled) return;
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files);
      }
    },
    [addFiles],
  );

  const handleFileChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
        addFiles(e.target.files);
      }
    },
    [addFiles],
  );

  const openFileDialog = useCallback(() => {
    inputRef.current?.click();
  }, []);

  const getInputProps = useCallback(
    (props: InputHTMLAttributes<HTMLInputElement> = {}) => ({
      ...props,
      accept: props.accept ?? accept,
      multiple: props.multiple ?? multiple,
      onChange: handleFileChange,
      ref: inputRef,
      type: 'file' as const,
    }),
    [accept, handleFileChange, multiple],
  );

  return [
    state,
    {
      addFiles,
      removeFile,
      clearFiles,
      clearErrors,
      handleDragEnter,
      handleDragLeave,
      handleDragOver,
      handleDrop,
      handleFileChange,
      openFileDialog,
      getInputProps,
    },
  ];
}
