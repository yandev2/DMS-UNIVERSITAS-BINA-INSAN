import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import type { ColumnDef } from '@tanstack/react-table';
import {
  createPostCategorySchema,
  createPostSchema,
  PERMISSIONS,
  type PostPeriod,
  type PostStatus,
} from '@dms/shared';
import {
  Check,
  ExternalLink,
  FileText,
  FolderPlus,
  Globe,
  Image as ImageIcon,
  Loader2,
  Newspaper,
  Pencil,
  Plus,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { AutoAlert } from '@/components/shared/auto-alert';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { FormDialog } from '@/components/shared/form-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { SavingBeamOverlay } from '@/components/shared/saving-beam-overlay';
import { SegmentedTabs } from '@/components/shared/segmented-tabs';
import { ServerDataTable, type DmsTableFeatures } from '@/components/shared/server-data-table';
import { StatusBadge, type StatusTone } from '@/components/shared/status-badge';
import { TableFilterBar } from '@/components/shared/table-filter-bar';
import { TableRowActions } from '@/components/shared/table-row-actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DatePicker } from '@/components/ui/date-picker';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useCurrentUserQuery } from '@/features/auth/api';
import { useDocumentsListQuery } from '@/features/documents/api';
import { useAcademicYearsQuery, useUnitsQuery } from '@/features/master/api';
import {
  resolveApiMediaUrl,
  useAdminPostDetailQuery,
  useAdminPostsQuery,
  useCreatePostCategoryMutation,
  useCreatePostMutation,
  useDeletePostCategoryMutation,
  useDeletePostMutation,
  useDeletePostPhotoMutation,
  useModeratePostMutation,
  usePostCategoriesQuery,
  useUpdatePostCategoryMutation,
  useUpdatePostMutation,
  useUpdatePostPhotoMutation,
} from '../api';
import { CmsLandingSettingsEditor } from './cms-landing-settings-editor';
import { PostDetailManagePanel } from './post-detail-manage-panel';

const LazyRichTextEditor = lazy(() =>
  import('@/components/ui/rich-text-editor').then((m) => ({ default: m.RichTextEditor })),
);

type WorkspaceTab = 'posts' | 'categories' | 'cms';

function postStatusMeta(st: PostStatus): { label: string; tone: StatusTone } {
  switch (st) {
    case 'published':
      return { label: 'Terbit', tone: 'success' };
    case 'pending_review':
      return { label: 'Menunggu Moderasi', tone: 'info' };
    case 'revision':
      return { label: 'Perlu Revisi', tone: 'warning' };
    case 'archived':
      return { label: 'Arsip', tone: 'neutral' };
    default:
      return { label: 'Draf', tone: 'neutral' };
  }
}

export interface PostsInitialSearch {
  status?: string;
}

export function AdminPostsCmsPage({ initialSearch }: { initialSearch?: PostsInitialSearch }) {
  const meQuery = useCurrentUserQuery();
  const user = meQuery.data;
  const isSuper = Boolean(user?.roles.includes('super_admin'));
  const canCreate = isSuper || Boolean(user?.permissions.includes('create:post'));
  const canModerate = isSuper || Boolean(user?.permissions.includes(PERMISSIONS.POST_MODERATE));
  const canManageCms =
    isSuper || Boolean(user?.permissions.includes(PERMISSIONS.CMS_MANAGE_LANDING_PAGE));

  const [tab, setTab] = useState<WorkspaceTab>('posts');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PostStatus | ''>(
    initialSearch?.status === 'draft' ||
      initialSearch?.status === 'pending_review' ||
      initialSearch?.status === 'revision' ||
      initialSearch?.status === 'published' ||
      initialSearch?.status === 'archived'
      ? initialSearch.status
      : '',
  );
  const [periodFilter, setPeriodFilter] = useState<PostPeriod | ''>('');
  const [unitFilter, setUnitFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [borangFilter, setBorangFilter] = useState<'' | 'yes' | 'no'>('');
  const [catSearch, setCatSearch] = useState('');

  const [showPostForm, setShowPostForm] = useState(false);
  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const hydratedEditIdRef = useRef<number | null>(null);
  const [selectedPostId, setSelectedPostId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; title: string } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Post form fields
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [postCategoryId, setPostCategoryId] = useState('');
  const [period, setPeriod] = useState<PostPeriod>('daily');
  const [unitId, setUnitId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [allowZip, setAllowZip] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isBorang, setIsBorang] = useState(false);
  const [submitNow, setSubmitNow] = useState(true);

  // Queued photos & linked public documents for new post
  const [queuedPhotos, setQueuedPhotos] = useState<
    Array<{ file: File; previewUrl: string; caption: string; isCover: boolean }>
  >([]);
  const [draftPhotoFile, setDraftPhotoFile] = useState<File | null>(null);
  const [draftPhotoCaption, setDraftPhotoCaption] = useState('');
  const [draftPhotoCover, setDraftPhotoCover] = useState(false);

  const [linkedDocs, setLinkedDocs] = useState<
    Array<{
      documentId: number;
      title: string;
      letterNumber: string | null;
      customButtonLabel: string;
    }>
  >([]);
  const [draftDocId, setDraftDocId] = useState('');
  const [draftDocLabel, setDraftDocLabel] = useState('');
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [saveProgress, setSaveProgress] = useState<{
    title: string;
    description: string;
    percent: number;
  } | null>(null);
  const [modNote, setModNote] = useState('');

  // Category form fields
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catColor, setCatColor] = useState('blue');
  const [editingCat, setEditingCat] = useState<{
    id: number;
    name: string;
    slug: string;
    color: string;
  } | null>(null);

  const postsQuery = useAdminPostsQuery({
    page,
    q: search.trim() || undefined,
    status: statusFilter || undefined,
    period: periodFilter || undefined,
    unitId: unitFilter ? Number(unitFilter) : undefined,
    postCategoryId: categoryFilter ? Number(categoryFilter) : undefined,
    isBorang: borangFilter === '' ? undefined : borangFilter === 'yes',
  });
  const detailQuery = useAdminPostDetailQuery(selectedPostId);
  const editDetailQuery = useAdminPostDetailQuery(editingPostId);
  const deleteEditPhoto = useDeletePostPhotoMutation(editingPostId ?? 0);
  const updateEditPhoto = useUpdatePostPhotoMutation(editingPostId ?? 0);
  const [editingPhotoId, setEditingPhotoId] = useState<number | null>(null);
  const [editingPhotoCaption, setEditingPhotoCaption] = useState('');
  const categoriesQuery = usePostCategoriesQuery();
  const unitsQuery = useUnitsQuery();
  const yearsQuery = useAcademicYearsQuery();
  const publicDocsQuery = useDocumentsListQuery({
    page: 1,
    limit: 50,
    visibility: 'public',
    status: 'approved',
  });
  const publicDocs = publicDocsQuery.data?.data ?? [];

  const createPost = useCreatePostMutation();
  const updatePost = useUpdatePostMutation();
  const moderatePost = useModeratePostMutation();
  const deletePost = useDeletePostMutation();
  const createCategory = useCreatePostCategoryMutation();
  const updateCategory = useUpdatePostCategoryMutation();
  const deleteCategory = useDeletePostCategoryMutation();

  const categories = useMemo(() => categoriesQuery.data ?? [], [categoriesQuery.data]);
  const units = unitsQuery.data ?? [];
  const years = yearsQuery.data ?? [];

  const [catColorFilter, setCatColorFilter] = useState('');
  const [catPage, setCatPage] = useState(1);
  const catPageSize = 15;

  const filteredPostCategories = useMemo(() => {
    const term = catSearch.trim().toLowerCase();
    return categories.filter((c) => {
      if (catColorFilter && c.color !== catColorFilter) return false;
      if (
        term &&
        !c.name.toLowerCase().includes(term) &&
        !c.slug.toLowerCase().includes(term) &&
        !c.color.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [categories, catSearch, catColorFilter]);

  const pagedPostCategories = useMemo(
    () => filteredPostCategories.slice((catPage - 1) * catPageSize, catPage * catPageSize),
    [filteredPostCategories, catPage],
  );

  type PostRow = NonNullable<typeof postsQuery.data>['data'][number];
  type PostCategoryRow = (typeof categories)[number];

  const postRows = postsQuery.data?.data ?? [];
  const postMeta = postsQuery.data?.meta;

  const postColumns = useMemo<ColumnDef<DmsTableFeatures, PostRow, unknown>[]>(
    () => [
      {
        accessorKey: 'title',
        header: 'Berita & Kategori',
        cell: ({ row }) => (
          <div className="max-w-[300px] space-y-1">
            <div
              className="truncate text-xs font-semibold text-foreground"
              title={row.original.title}
            >
              {row.original.title}
            </div>
            <div className="flex items-center gap-1 whitespace-nowrap">
              <StatusBadge label={row.original.categoryName} tone="info" />
              {row.original.isPinned ? <StatusBadge label="Pinned" tone="warning" /> : null}
              {row.original.isBorang ? <StatusBadge label="Borang" tone="success" /> : null}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'unitCode',
        header: 'Unit & Periode',
        cell: ({ row }) => (
          <div className="max-w-[200px] space-y-0.5">
            <div
              className="truncate text-xs font-semibold text-foreground"
              title={row.original.unitCode}
            >
              {row.original.unitCode}
            </div>
            <div
              className="truncate text-[11px] capitalize text-muted-foreground"
              title={`${row.original.period} • ${row.original.authorName}`}
            >
              {row.original.period} • {row.original.authorName}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'photosCount',
        header: 'Galeri & Views',
        cell: ({ row }) => (
          <div className="space-y-0.5 whitespace-nowrap text-[11px] text-muted-foreground">
            <div>{row.original.photosCount} foto</div>
            <div>{row.original.viewsCount} lihat</div>
          </div>
        ),
      },
      {
        accessorKey: 'status',
        header: 'Status',
        cell: ({ row }) => {
          const st = postStatusMeta(row.original.status);
          return <StatusBadge label={st.label} tone={st.tone} />;
        },
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => (
          <TableRowActions
            className="w-full"
            actions={[
              {
                key: 'edit',
                label: 'Edit',
                icon: Pencil,
                tone: 'primary',
                showLabel: true,
                hidden: !row.original.canEdit,
                onClick: () => openEditPostForm(row.original.id),
              },
              {
                key: 'manage',
                label: row.original.canModerate
                  ? `Moderasi & Galeri ${row.original.title}`
                  : `Kelola Galeri ${row.original.title}`,
                icon: ShieldCheck,
                tone: 'default',
                hidden: !row.original.canEdit && !row.original.canModerate,
                onClick: () => openManagePost(row.original.id),
              },
              {
                key: 'public',
                label: `Lihat berita publik ${row.original.title}`,
                icon: ExternalLink,
                tone: 'default',
                hidden: row.original.status !== 'published',
                href: `/berita/${encodeURIComponent(row.original.slug)}`,
                target: '_blank',
                rel: 'noreferrer',
              },
              {
                key: 'delete',
                label: `Hapus ${row.original.title}`,
                icon: Trash2,
                tone: 'danger',
                hidden: !row.original.canDelete,
                onClick: () => setDeleteTarget({ id: row.original.id, title: row.original.title }),
              },
            ]}
          />
        ),
      },
    ],
    [],
  );

  const postCategoryColumns = useMemo<ColumnDef<DmsTableFeatures, PostCategoryRow, unknown>[]>(
    () => [
      {
        accessorKey: 'name',
        header: 'Nama Kategori',
        cell: ({ row }) => (
          <div
            className="max-w-[220px] truncate text-xs font-semibold text-foreground"
            title={row.original.name}
          >
            {row.original.name}
          </div>
        ),
      },
      {
        accessorKey: 'slug',
        header: 'Slug',
        cell: ({ row }) => (
          <div
            className="max-w-[200px] truncate font-mono text-[11px] text-muted-foreground"
            title={row.original.slug}
          >
            {row.original.slug}
          </div>
        ),
      },
      {
        accessorKey: 'color',
        header: 'Warna Badge',
        cell: ({ row }) => <StatusBadge label={row.original.color} tone="info" />,
      },
      {
        id: 'actions',
        header: () => <span className="block text-right">Aksi</span>,
        cell: ({ row }) => {
          const c = row.original;
          return (
            <TableRowActions
              className="w-full"
              actions={[
                {
                  key: 'edit',
                  label: `Edit kategori ${c.name}`,
                  icon: Pencil,
                  tone: 'primary',
                  hidden: !canModerate,
                  onClick: () =>
                    setEditingCat({
                      id: c.id,
                      name: c.name,
                      slug: c.slug,
                      color: c.color,
                    }),
                },
                {
                  key: 'delete',
                  label: `Hapus kategori ${c.name}`,
                  icon: Trash2,
                  tone: 'danger',
                  hidden: !canModerate,
                  onClick: () => {
                    void (async () => {
                      setFeedback(null);
                      try {
                        await deleteCategory.mutateAsync(c.id);
                        setFeedback({
                          type: 'ok',
                          text: `Kategori '${c.name}' berhasil dihapus.`,
                        });
                      } catch (err) {
                        setFeedback({
                          type: 'err',
                          text:
                            err instanceof Error ? err.message : 'Gagal menghapus kategori berita.',
                        });
                      }
                    })();
                  },
                },
              ]}
            />
          );
        },
      },
    ],
    [canModerate, deleteCategory],
  );

  const resetPostForm = () => {
    setSelectedPostId(null);
    setTitle('');
    setSlug('');
    setSlugEdited(false);
    setPostCategoryId(categories[0] ? String(categories[0].id) : '');
    setPeriod('daily');
    setUnitId(user?.unit?.id ? String(user.unit.id) : units[0] ? String(units[0].id) : '');
    const activeYr = years.find((y) => y.isActive);
    setAcademicYearId(activeYr ? String(activeYr.id) : '');
    setEventDate('');
    setEventLocation('');
    setExcerpt('');
    setContent('');
    setAllowZip(true);
    setIsFeatured(false);
    setIsPinned(false);
    setIsBorang(false);
    setSubmitNow(true);
    setQueuedPhotos((prev) => {
      for (const p of prev) URL.revokeObjectURL(p.previewUrl);
      return [];
    });
    setDraftPhotoFile(null);
    setDraftPhotoCaption('');
    setDraftPhotoCover(false);
    setLinkedDocs([]);
    setDraftDocId('');
    setDraftDocLabel('');
  };

  const openCreatePost = () => {
    setEditingPostId(null);
    hydratedEditIdRef.current = null;
    resetPostForm();
    setShowPostForm(true);
  };

  const openEditPostForm = (id: number) => {
    resetPostForm();
    hydratedEditIdRef.current = null;
    setEditingPostId(id);
    setSelectedPostId(null);
    setShowPostForm(true);
    setFeedback(null);
  };

  const openManagePost = (id: number) => {
    setSelectedPostId(id);
    setShowPostForm(false);
    setEditingPostId(null);
    setFeedback(null);
  };

  // Sinkronkan isi form ketika data detail berita untuk mode Edit selesai dimuat
  useEffect(() => {
    if (!showPostForm || !editingPostId || !editDetailQuery.data) return;
    if (editDetailQuery.data.id !== editingPostId) return;
    if (hydratedEditIdRef.current === editingPostId) return;

    const d = editDetailQuery.data;
    hydratedEditIdRef.current = d.id;
    setTitle(d.title);
    setSlug(d.slug);
    setSlugEdited(true);
    setPostCategoryId(String(d.postCategoryId));
    setPeriod(d.period);
    setUnitId(String(d.unitId));
    setAcademicYearId(d.academicYearId ? String(d.academicYearId) : '');
    setEventDate(d.eventDate ?? '');
    setEventLocation(d.eventLocation ?? '');
    setExcerpt(d.excerpt ?? '');
    setContent(d.content);
    setAllowZip(d.allowPublicZipDownload);
    setIsFeatured(d.isFeatured);
    setIsPinned(d.isPinned);
    setIsBorang(d.isBorang);
    setSubmitNow(d.status === 'published' || d.status === 'pending_review');
    setLinkedDocs(
      d.attachedDocuments.map((doc) => ({
        documentId: doc.documentId,
        title: doc.title,
        letterNumber: doc.documentNumber,
        customButtonLabel: doc.customButtonLabel ?? '',
      })),
    );
  }, [showPostForm, editingPostId, editDetailQuery.data]);

  const handleSavePostForm = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const parsed = createPostSchema.safeParse({
      title,
      slug: slug.trim() || undefined,
      postCategoryId: Number(postCategoryId),
      period,
      unitId: Number(unitId),
      academicYearId: academicYearId ? Number(academicYearId) : null,
      eventDate: eventDate || null,
      eventLocation: eventLocation.trim() || null,
      excerpt: excerpt.trim() || null,
      content,
      allowPublicZipDownload: allowZip,
      isFeatured,
      isPinned,
      isBorang,
      attachedDocuments: linkedDocs.map((d) => ({
        documentId: d.documentId,
        customButtonLabel: d.customButtonLabel.trim() || null,
      })),
      submitNow,
    });
    if (!parsed.success) {
      setFeedback({
        type: 'err',
        text: parsed.error.issues[0]?.message ?? 'Input berita tidak valid',
      });
      return;
    }

    try {
      const isEditMode = editingPostId !== null;
      const totalPhotos = queuedPhotos.length;

      setSaveProgress({
        title: isEditMode ? 'Menyimpan Perubahan Warta...' : 'Menyimpan Naskah Warta...',
        description:
          totalPhotos > 0
            ? `Menyimpan data berita sebelum mengunggah ${totalPhotos} foto dokumentasi.`
            : 'Mengirim naskah berita dan pengaturan publikasi ke server DMS.',
        percent: totalPhotos > 0 ? 20 : 55,
      });

      const saved = isEditMode
        ? await updatePost.mutateAsync({ id: editingPostId, input: parsed.data })
        : await createPost.mutateAsync(parsed.data);

      if (totalPhotos > 0) {
        setIsUploadingPhotos(true);
        for (let idx = 0; idx < queuedPhotos.length; idx++) {
          const p = queuedPhotos[idx];
          if (!p) continue;
          setSaveProgress({
            title: `Mengunggah Foto ${idx + 1} dari ${totalPhotos}...`,
            description: p.file.name,
            percent: Math.round(25 + ((idx + 0.5) / totalPhotos) * 70),
          });
          const fd = new FormData();
          fd.append('file', p.file);
          if (p.caption.trim()) fd.append('caption', p.caption.trim());
          if (p.isCover) fd.append('isCover', 'true');
          await fetch(resolveApiMediaUrl(`/api/v1/posts/${saved.id}/photos`) ?? '', {
            method: 'POST',
            credentials: 'include',
            body: fd,
          });
        }
        setSaveProgress({
          title: 'Menyelesaikan Penyimpanan...',
          description: 'Memperbarui daftar warta dan galeri dokumentasi.',
          percent: 100,
        });
        setIsUploadingPhotos(false);
      }

      const uploadedCount = totalPhotos;
      setShowPostForm(false);
      setEditingPostId(null);
      hydratedEditIdRef.current = null;
      resetPostForm();
      if (!isEditMode) {
        setSelectedPostId(saved.id);
      }
      setFeedback({
        type: 'ok',
        text: isEditMode
          ? `Berita '${saved.title}' berhasil diperbarui${
              uploadedCount > 0 ? ` (+${uploadedCount} foto baru)` : ''
            }.`
          : `Berita '${saved.title}' berhasil disimpan (${saved.status})${
              uploadedCount > 0 ? ` beserta ${uploadedCount} foto galeri` : ''
            }.`,
      });
    } catch (err) {
      setIsUploadingPhotos(false);
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : editingPostId !== null
              ? 'Gagal memperbarui berita'
              : 'Gagal membuat berita',
      });
    } finally {
      setSaveProgress(null);
    }
  };

  const handleModerate = async (action: 'publish' | 'revision' | 'archive') => {
    if (!selectedPostId) return;
    setFeedback(null);
    if (action === 'revision' && modNote.trim().length < 3) {
      setFeedback({ type: 'err', text: 'Catatan revisi minimal 3 karakter wajib diisi.' });
      return;
    }
    try {
      await moderatePost.mutateAsync({
        id: selectedPostId,
        input: { action, moderationNote: modNote.trim() || null },
      });
      setModNote('');
      setFeedback({ type: 'ok', text: `Moderasi berita (${action}) berhasil diterapkan.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memoderasi berita',
      });
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const parsed = createPostCategorySchema.safeParse({
      name: catName,
      slug:
        catSlug.trim() ||
        catName
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, '-'),
      color: catColor,
      orderIndex: categories.length + 1,
      isActive: true,
    });
    if (!parsed.success) {
      setFeedback({
        type: 'err',
        text: parsed.error.issues[0]?.message ?? 'Input kategori tidak valid',
      });
      return;
    }
    try {
      await createCategory.mutateAsync(parsed.data);
      setCatName('');
      setCatSlug('');
      setFeedback({ type: 'ok', text: `Kategori berita '${parsed.data.name}' ditambahkan.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah kategori',
      });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Portal Berita, Dokumentasi & CMS Beranda"
        description="Kelola warta kampus, moderasi publikasi, kompresi foto otomatis WebP <= 980 KB + ZIP streaming, serta pengaturan CMS halaman utama."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              to="/berita"
              target="_blank"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-accent"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Buka Portal Berita</span>
            </Link>
            {canCreate ? (
              <Button size="sm" onClick={openCreatePost}>
                <Plus className="h-4 w-4" />
                <span>Tulis Berita Baru</span>
              </Button>
            ) : null}
          </div>
        }
      />

      <SegmentedTabs<'posts' | 'categories' | 'cms'>
        ariaLabel="Tab Berita dan CMS"
        value={tab}
        onChange={setTab}
        items={[
          {
            id: 'posts',
            label: 'Warta & Moderasi',
            icon: Newspaper,
            badge: postsQuery.data?.meta?.total ?? 0,
          },
          {
            id: 'categories',
            label: 'Kategori Berita',
            icon: FolderPlus,
            badge: categories.length,
          },
          ...(canManageCms
            ? [{ id: 'cms' as const, label: 'CMS Landing Page (/)', icon: Globe }]
            : []),
        ]}
      />

      {feedback ? (
        <AutoAlert
          type={feedback.type === 'ok' ? 'success' : 'error'}
          message={feedback.text}
          onClose={() => setFeedback(null)}
        />
      ) : null}

      {/* ======================== TAB 1: POSTS ======================== */}
      {tab === 'posts' ? (
        <div className="space-y-5">
          <FormDialog
            open={showPostForm}
            onOpenChange={(open) => {
              if (!open && (createPost.isPending || updatePost.isPending || isUploadingPhotos)) {
                return;
              }
              setShowPostForm(open);
              if (!open) {
                setEditingPostId(null);
                hydratedEditIdRef.current = null;
              }
            }}
            title={editingPostId !== null ? 'Edit Berita & Kegiatan' : 'Buat Berita & Kegiatan'}
            description={
              editingPostId !== null
                ? 'Perbarui naskah berita, galeri foto dokumentasi, tautan naskah dinas publik, dan pengaturan publikasi.'
                : 'Susun naskah berita, galeri foto dokumentasi, tautan naskah dinas publik, dan pengaturan publikasi.'
            }
            widthClassName="max-w-5xl"
          >
            {editingPostId !== null && editDetailQuery.isPending ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                Memuat data berita untuk disunting...
              </div>
            ) : (
              <form onSubmit={(e) => void handleSavePostForm(e)} className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-12">
                  {/* Left Column: Konten + Galeri Foto + Tautan Naskah Dinas */}
                  <div className="space-y-5 lg:col-span-8">
                    {/* Section 1: Konten Berita */}
                    <div className="space-y-3.5 rounded-lg border border-border bg-muted/10 p-4">
                      <div className="flex items-start gap-2.5 border-b border-border pb-2.5">
                        <Newspaper className="mt-0.5 h-4 w-4 text-primary" />
                        <div>
                          <h3 className="text-xs font-semibold text-foreground">
                            Konten Berita & Liputan Kegiatan
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            Susun judul naskah berita, ringkasan kartu pengumuman, dan artikel
                            lengkap liputan kegiatan.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-title">Judul Berita / Nama Acara *</Label>
                        <Input
                          id="p-title"
                          placeholder="Contoh: Penandatanganan MoU Kerja Sama Riset Terapan dengan PT Telkom Indonesia"
                          value={title}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTitle(val);
                            if (!slugEdited) {
                              setSlug(
                                val
                                  .toLowerCase()
                                  .replace(/[^a-z0-9]+/g, '-')
                                  .replace(/^-+|-+$/g, '')
                                  .slice(0, 120),
                              );
                            }
                          }}
                          required
                        />
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-slug">Slug URL Publik *</Label>
                        <Input
                          id="p-slug"
                          value={slug}
                          onChange={(e) => {
                            setSlug(e.target.value);
                            setSlugEdited(true);
                          }}
                          placeholder="penandatanganan-mou-kerja-sama"
                        />
                        <p className="text-[11px] text-muted-foreground">
                          Alamat URL publik naskah berita:{' '}
                          <code className="font-mono">/berita/{slug || '...'}</code>
                        </p>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-excerpt">Ringkasan / Abstrak Berita (Excerpt)</Label>
                        <Textarea
                          id="p-excerpt"
                          rows={2}
                          placeholder="Tuliskan 1-2 kalimat ringkasan kegiatan yang menarik untuk ditampilkan pada kartu feed portal publik..."
                          value={excerpt}
                          onChange={(e) => setExcerpt(e.target.value)}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="p-content">Isi Lengkap Berita / Uraian Kegiatan *</Label>
                        <Suspense fallback={<Skeleton className="h-[260px] w-full rounded-lg" />}>
                          <LazyRichTextEditor
                            id="p-content"
                            placeholder="Tuliskan narasi lengkap kegiatan, latar belakang, sambutan pimpinan, hasil acara, dan penutup..."
                            value={content}
                            onChange={setContent}
                            disabled={createPost.isPending || updatePost.isPending}
                            minHeightClassName="min-h-[210px]"
                          />
                        </Suspense>
                      </div>
                    </div>

                    {/* Section 2: Galeri Multi-Foto Dokumentasi */}
                    <div className="space-y-3 rounded-lg border border-border bg-muted/10 p-4">
                      <div className="flex items-start gap-2.5 border-b border-border pb-2.5">
                        <ImageIcon className="mt-0.5 h-4 w-4 text-primary" />
                        <div>
                          <h3 className="text-xs font-semibold text-foreground">
                            Galeri Multi-Foto Dokumentasi Kegiatan
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            Unggah dokumentasi foto kegiatan beresolusi tinggi. Anda dapat
                            menambahkan banyak foto, takarir (caption), dan menetapkan foto sampul
                            utama (cover).
                          </p>
                        </div>
                      </div>

                      {editingPostId !== null &&
                      editDetailQuery.data &&
                      editDetailQuery.data.photos.length > 0 ? (
                        <div className="space-y-2 border-b border-border pb-3">
                          <div className="text-[11px] font-semibold text-muted-foreground">
                            Foto Tersimpan ({editDetailQuery.data.photos.length})
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                            {editDetailQuery.data.photos.map((p) => {
                              const isEditingCaption = editingPhotoId === p.id;
                              const isBusy = updateEditPhoto.isPending || deleteEditPhoto.isPending;

                              const handleSaveCaption = async () => {
                                await updateEditPhoto.mutateAsync({
                                  photoId: p.id,
                                  caption: editingPhotoCaption.trim() || null,
                                });
                                setEditingPhotoId(null);
                                setEditingPhotoCaption('');
                              };

                              return (
                                <div
                                  key={p.id}
                                  className={`flex flex-col overflow-hidden rounded-md border bg-card transition-colors ${
                                    p.isCover
                                      ? 'border-primary/60 ring-1 ring-primary/20'
                                      : 'border-border'
                                  }`}
                                >
                                  <div className="relative">
                                    <img
                                      src={resolveApiMediaUrl(p.thumbnailUrl || p.fileUrl) ?? ''}
                                      alt={p.caption || p.originalFileName}
                                      className="h-28 w-full object-cover object-center"
                                      loading="lazy"
                                    />
                                    {p.isCover ? (
                                      <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground shadow-xs">
                                        <Star className="h-2.5 w-2.5 fill-current" />
                                        <span>Sampul</span>
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="flex flex-1 flex-col justify-between gap-2 p-2 text-[11px]">
                                    {isEditingCaption ? (
                                      <div className="space-y-1.5">
                                        <Input
                                          value={editingPhotoCaption}
                                          placeholder="Keterangan / judul foto..."
                                          aria-label="Edit keterangan foto"
                                          className="h-7 text-xs"
                                          autoFocus
                                          onChange={(e) => setEditingPhotoCaption(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              void handleSaveCaption();
                                            } else if (e.key === 'Escape') {
                                              setEditingPhotoId(null);
                                              setEditingPhotoCaption('');
                                            }
                                          }}
                                        />
                                        <div className="flex items-center justify-end gap-1">
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="ghost"
                                            className="h-6 px-2 text-[10.5px]"
                                            disabled={isBusy}
                                            onClick={() => {
                                              setEditingPhotoId(null);
                                              setEditingPhotoCaption('');
                                            }}
                                          >
                                            <X className="h-3 w-3" />
                                            <span>Batal</span>
                                          </Button>
                                          <Button
                                            type="button"
                                            size="sm"
                                            className="h-6 px-2 text-[10.5px]"
                                            disabled={isBusy}
                                            onClick={() => void handleSaveCaption()}
                                          >
                                            <Check className="h-3 w-3" />
                                            <span>Simpan</span>
                                          </Button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div
                                        className="line-clamp-2 min-h-[2rem] text-xs leading-snug text-foreground"
                                        title={p.caption || p.originalFileName}
                                      >
                                        {p.caption ? (
                                          p.caption
                                        ) : (
                                          <span className="italic text-muted-foreground">
                                            {p.originalFileName}
                                          </span>
                                        )}
                                      </div>
                                    )}

                                    <div className="flex items-center justify-between gap-1 border-t border-border/60 pt-1.5">
                                      {p.isCover ? (
                                        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-primary">
                                          <Star className="h-3 w-3 fill-current" />
                                          <span>Sampul Utama</span>
                                        </span>
                                      ) : (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-6 gap-1 px-2 text-[10.5px]"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void updateEditPhoto.mutateAsync({
                                              photoId: p.id,
                                              isCover: true,
                                            })
                                          }
                                        >
                                          <Star className="h-2.5 w-2.5" />
                                          <span>Jadikan Sampul</span>
                                        </Button>
                                      )}

                                      <div className="flex items-center gap-0.5">
                                        {!isEditingCaption ? (
                                          <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="h-6 w-6 text-muted-foreground hover:text-foreground"
                                            aria-label={`Edit keterangan foto ${p.originalFileName}`}
                                            title="Edit keterangan / judul foto"
                                            disabled={isBusy}
                                            onClick={() => {
                                              setEditingPhotoId(p.id);
                                              setEditingPhotoCaption(p.caption ?? '');
                                            }}
                                          >
                                            <Pencil className="h-3 w-3" />
                                          </Button>
                                        ) : null}
                                        <Button
                                          type="button"
                                          size="icon"
                                          variant="ghost"
                                          className="h-6 w-6 shrink-0 text-destructive"
                                          aria-label={`Hapus foto ${p.originalFileName}`}
                                          title="Hapus foto"
                                          disabled={isBusy}
                                          onClick={() => void deleteEditPhoto.mutateAsync(p.id)}
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </Button>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="p-photo-file">Berkas Foto</Label>
                          <FileUpload
                            id="p-photo-file"
                            accept="image/*"
                            value={draftPhotoFile}
                            onChange={setDraftPhotoFile}
                            compact
                            label="Seret & Jatuhkan foto ke sini atau klik untuk memilih"
                          />
                        </div>
                        <div className="space-y-3">
                          <div className="space-y-1">
                            <Label htmlFor="p-photo-cap">Keterangan / Momen Foto</Label>
                            <Input
                              id="p-photo-cap"
                              placeholder="Contoh: Sesi penyerahan cinderamata oleh Rektor..."
                              value={draftPhotoCaption}
                              onChange={(e) => setDraftPhotoCaption(e.target.value)}
                            />
                          </div>
                          <label className="flex items-center gap-2 text-xs">
                            <input
                              type="checkbox"
                              checked={draftPhotoCover}
                              onChange={(e) => setDraftPhotoCover(e.target.checked)}
                            />
                            <span>Jadikan Foto Sampul Utama (Cover)</span>
                          </label>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!draftPhotoFile}
                            onClick={() => {
                              if (!draftPhotoFile) return;
                              setQueuedPhotos((prev) => [
                                ...(draftPhotoCover
                                  ? prev.map((item) => ({ ...item, isCover: false }))
                                  : prev),
                                {
                                  file: draftPhotoFile,
                                  previewUrl: URL.createObjectURL(draftPhotoFile),
                                  caption: draftPhotoCaption,
                                  isCover: draftPhotoCover || prev.length === 0,
                                },
                              ]);
                              setDraftPhotoFile(null);
                              setDraftPhotoCaption('');
                              setDraftPhotoCover(false);
                            }}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>Tambahkan ke Galeri</span>
                          </Button>
                        </div>
                      </div>

                      {queuedPhotos.length > 0 ? (
                        <div className="space-y-2 border-t border-border pt-2.5">
                          {queuedPhotos.map((p, idx) => (
                            <div
                              key={`${p.file.name}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card p-2.5 text-xs"
                            >
                              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                <img
                                  src={p.previewUrl}
                                  alt={p.file.name}
                                  className="h-12 w-16 shrink-0 rounded border border-border object-cover"
                                />
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="truncate font-medium text-foreground">
                                    {p.file.name}
                                  </div>
                                  <Input
                                    value={p.caption}
                                    placeholder="Tambah / ubah keterangan foto..."
                                    className="h-7 text-xs"
                                    onChange={(e) =>
                                      setQueuedPhotos((prev) =>
                                        prev.map((item, i) =>
                                          i === idx ? { ...item, caption: e.target.value } : item,
                                        ),
                                      )
                                    }
                                  />
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={p.isCover ? 'default' : 'outline'}
                                  className="h-7 px-2 text-[11px]"
                                  onClick={() =>
                                    setQueuedPhotos((prev) =>
                                      prev.map((item, i) => ({
                                        ...item,
                                        isCover: i === idx,
                                      })),
                                    )
                                  }
                                >
                                  {p.isCover ? 'Cover Utama' : 'Jadikan Cover'}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-destructive"
                                  aria-label={`Hapus ${p.file.name}`}
                                  onClick={() =>
                                    setQueuedPhotos((prev) => {
                                      const target = prev[idx];
                                      if (target) URL.revokeObjectURL(target.previewUrl);
                                      return prev.filter((_, i) => i !== idx);
                                    })
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {/* Section 3: Tautan Naskah Dinas Sah Terkait (Publik) */}
                    <div className="space-y-3 rounded-lg border border-border bg-muted/10 p-4">
                      <div className="flex items-start gap-2.5 border-b border-border pb-2.5">
                        <FileText className="mt-0.5 h-4 w-4 text-primary" />
                        <div>
                          <h3 className="text-xs font-semibold text-foreground">
                            Tautan Naskah Dinas Sah Terkait (Publik)
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            Tautkan naskah dinas resmi (SK Rektor, Berita Acara, Lembar MoU) yang
                            relevan. Hanya dokumen berstatus Disahkan &amp; Publik yang dapat
                            ditautkan.
                          </p>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="p-link-doc">Pilih Naskah Dinas Sah (Publik)</Label>
                          <Select
                            id="p-link-doc"
                            value={draftDocId}
                            onChange={(e) => setDraftDocId(e.target.value)}
                          >
                            <option value="">-- Pilih Dokumen Publik --</option>
                            {publicDocs.map((d) => (
                              <option key={d.id} value={String(d.id)}>
                                {d.documentNumber ? `[${d.documentNumber}] ` : ''}
                                {d.title}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="p-link-label">Label Tombol Tautan (Opsional)</Label>
                          <Input
                            id="p-link-label"
                            placeholder="Contoh: Unduh Salinan SK Rektor (.PDF)"
                            value={draftDocLabel}
                            onChange={(e) => setDraftDocLabel(e.target.value)}
                          />
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!draftDocId}
                        onClick={() => {
                          const docIdNum = Number(draftDocId);
                          const found = publicDocs.find((d) => d.id === docIdNum);
                          if (!found || linkedDocs.some((l) => l.documentId === docIdNum)) return;
                          setLinkedDocs((prev) => [
                            ...prev,
                            {
                              documentId: docIdNum,
                              title: found.title,
                              letterNumber: found.documentNumber,
                              customButtonLabel: draftDocLabel,
                            },
                          ]);
                          setDraftDocId('');
                          setDraftDocLabel('');
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Tambahkan ke Tautan</span>
                      </Button>

                      {linkedDocs.length > 0 ? (
                        <div className="space-y-1.5 border-t border-border pt-2.5">
                          {linkedDocs.map((d) => (
                            <div
                              key={d.documentId}
                              className="flex items-center justify-between gap-2 rounded border border-border bg-card px-2.5 py-1.5 text-xs"
                            >
                              <div className="min-w-0 truncate">
                                <span className="font-medium text-foreground">
                                  {d.letterNumber ? `[${d.letterNumber}] ` : ''}
                                  {d.title}
                                </span>
                                {d.customButtonLabel ? (
                                  <span className="text-muted-foreground">
                                    {' '}
                                    • Tombol: {d.customButtonLabel}
                                  </span>
                                ) : null}
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-6 w-6 text-destructive"
                                onClick={() =>
                                  setLinkedDocs((prev) =>
                                    prev.filter((item) => item.documentId !== d.documentId),
                                  )
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Right Column: Klasifikasi & Pelaksana Acara + Status Moderasi & Publikasi */}
                  <div className="space-y-5 lg:col-span-4">
                    <div className="space-y-3 rounded-lg border border-border bg-muted/10 p-4">
                      <div className="border-b border-border pb-2">
                        <h3 className="text-xs font-semibold text-foreground">
                          Klasifikasi &amp; Pelaksana Acara
                        </h3>
                        <p className="text-[11px] text-muted-foreground">
                          Tentukan kategori pengumuman, unit penyelenggara, dan waktu acara.
                        </p>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-cat">Kategori Berita / Acara *</Label>
                        <Select
                          id="p-cat"
                          value={postCategoryId}
                          onChange={(e) => setPostCategoryId(e.target.value)}
                          required
                        >
                          <option value="">-- Pilih salah satu opsi --</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-period">Jenis Edisi Berita *</Label>
                        <Select
                          id="p-period"
                          value={period}
                          onChange={(e) => setPeriod(e.target.value as PostPeriod)}
                        >
                          <option value="daily">Berita Harian</option>
                          <option value="weekly">Berita Mingguan</option>
                          <option value="monthly">Berita Bulanan</option>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-unit">Unit Kerja / Ormawa Penyelenggara *</Label>
                        <Select
                          id="p-unit"
                          value={unitId}
                          onChange={(e) => setUnitId(e.target.value)}
                          disabled={!isSuper}
                          required
                        >
                          <option value="">-- Pilih Unit --</option>
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              [{u.code}] {u.name}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-year">Tahun Akademik</Label>
                        <Select
                          id="p-year"
                          value={academicYearId}
                          onChange={(e) => setAcademicYearId(e.target.value)}
                        >
                          <option value="">-- Opsional --</option>
                          {years.map((y) => (
                            <option key={y.id} value={y.id}>
                              {y.name}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-ev-date">Tanggal Acara / Kegiatan</Label>
                        <DatePicker
                          id="p-ev-date"
                          value={eventDate}
                          onChange={setEventDate}
                          placeholder="Pilih tanggal..."
                        />
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-ev-loc">Lokasi Kegiatan</Label>
                        <Input
                          id="p-ev-loc"
                          placeholder="Contoh: Aula Gedung A UNIVBI"
                          value={eventLocation}
                          onChange={(e) => setEventLocation(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="space-y-3 rounded-lg border border-border bg-muted/10 p-4">
                      <div className="flex items-start gap-2 border-b border-border pb-2">
                        <ShieldCheck className="mt-0.5 h-4 w-4 text-primary" />
                        <div>
                          <h3 className="text-xs font-semibold text-foreground">
                            Status Moderasi &amp; Publikasi
                          </h3>
                          <p className="text-[11px] text-muted-foreground">
                            Alur editorial terpusat oleh Tim Humas Universitas.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="p-status">Status Artikel *</Label>
                        <Select
                          id="p-status"
                          value={submitNow ? 'submit' : 'draft'}
                          onChange={(e) => setSubmitNow(e.target.value === 'submit')}
                        >
                          <option value="draft">Draf Artikel</option>
                          <option value="submit">
                            {canModerate ? 'Terbitkan Langsung' : 'Ajukan Moderasi Humas'}
                          </option>
                        </Select>
                      </div>

                      <div className="space-y-2.5 pt-1 text-xs">
                        {canModerate ? (
                          <>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isFeatured}
                                onChange={(e) => setIsFeatured(e.target.checked)}
                              />
                              <span>Berita Utama (Featured Headline)</span>
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={isPinned}
                                onChange={(e) => setIsPinned(e.target.checked)}
                              />
                              <span>Sematkan di Atas (Pinned)</span>
                            </label>
                          </>
                        ) : null}
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isBorang}
                            onChange={(e) => setIsBorang(e.target.checked)}
                          />
                          <span>Dokumentasi Terkait Borang</span>
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={allowZip}
                            onChange={(e) => setAllowZip(e.target.checked)}
                          />
                          <span>Izinkan Unduh Galeri ZIP Publik</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={createPost.isPending || updatePost.isPending || isUploadingPhotos}
                    onClick={() => {
                      setShowPostForm(false);
                      setEditingPostId(null);
                      hydratedEditIdRef.current = null;
                    }}
                  >
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={createPost.isPending || updatePost.isPending || isUploadingPhotos}
                  >
                    {createPost.isPending || updatePost.isPending || isUploadingPhotos ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : editingPostId !== null ? (
                      'Simpan Perubahan'
                    ) : (
                      'Simpan Berita'
                    )}
                  </Button>
                </div>
              </form>
            )}
          </FormDialog>

          <SavingBeamOverlay
            open={createPost.isPending || updatePost.isPending || isUploadingPhotos}
            title={
              saveProgress?.title ??
              (editingPostId !== null
                ? 'Menyimpan Perubahan Warta...'
                : 'Menyimpan Naskah Warta...')
            }
            description={
              saveProgress?.description ??
              'Mohon tunggu, sistem sedang mengirim data ke server DMS.'
            }
            progress={saveProgress?.percent}
          />

          {/* Selected Post Photo Manager & Moderation Panel */}
          <FormDialog
            open={Boolean(selectedPostId && detailQuery.data)}
            onOpenChange={(o) => {
              if (!o) setSelectedPostId(null);
            }}
            title="Kelola Berita, Galeri & Moderasi"
            widthClassName="max-w-5xl"
          >
            {selectedPostId && detailQuery.data ? (
              <PostDetailManagePanel
                post={detailQuery.data}
                canModerate={canModerate}
                modNote={modNote}
                onModNoteChange={setModNote}
                onModerate={(act) => void handleModerate(act)}
                isModerating={moderatePost.isPending}
                onSubmitForReview={async () => {
                  await updatePost.mutateAsync({
                    id: selectedPostId,
                    input: { submitNow: true },
                  });
                  setFeedback({ type: 'ok', text: 'Berita diajukan ke antrean moderasi.' });
                }}
                onClose={() => setSelectedPostId(null)}
                onFeedback={setFeedback}
              />
            ) : null}
          </FormDialog>

          <div className="space-y-4">
            <TableFilterBar
              searchValue={search}
              onSearchChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              searchPlaceholder="Cari judul berita atau lokasi kegiatan..."
              activeFilterCount={
                (search.trim() ? 1 : 0) +
                (statusFilter ? 1 : 0) +
                (periodFilter ? 1 : 0) +
                (unitFilter ? 1 : 0) +
                (categoryFilter ? 1 : 0) +
                (borangFilter ? 1 : 0)
              }
              onReset={() => {
                setSearch('');
                setStatusFilter('');
                setPeriodFilter('');
                setUnitFilter('');
                setCategoryFilter('');
                setBorangFilter('');
                setPage(1);
              }}
              resultSummary={postMeta ? `${postMeta.total} berita` : undefined}
              filterModalTitle="Filter Warta & Publikasi"
              filterModalDescription="Saring daftar berita berdasarkan status moderasi, periode edisi, kategori, unit penyelenggara, dan tanda bukti borang."
              filterModalCount={
                (statusFilter ? 1 : 0) +
                (periodFilter ? 1 : 0) +
                (unitFilter ? 1 : 0) +
                (categoryFilter ? 1 : 0) +
                (borangFilter ? 1 : 0)
              }
              onResetModalFilters={() => {
                setStatusFilter('');
                setPeriodFilter('');
                setUnitFilter('');
                setCategoryFilter('');
                setBorangFilter('');
                setPage(1);
              }}
              filterModalContent={
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-post-status">Status Berita</Label>
                    <Select
                      id="filter-post-status"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value as PostStatus | '');
                        setPage(1);
                      }}
                    >
                      <option value="">Semua Status</option>
                      <option value="draft">Draf</option>
                      <option value="pending_review">Menunggu Moderasi</option>
                      <option value="revision">Perlu Revisi</option>
                      <option value="published">Terbit</option>
                      <option value="archived">Arsip</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-post-period">Periode Edisi</Label>
                    <Select
                      id="filter-post-period"
                      value={periodFilter}
                      onChange={(e) => {
                        setPeriodFilter(e.target.value as PostPeriod | '');
                        setPage(1);
                      }}
                    >
                      <option value="">Semua Periode</option>
                      <option value="daily">Harian</option>
                      <option value="weekly">Mingguan</option>
                      <option value="monthly">Bulanan</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-post-category">Kategori Berita</Label>
                    <Select
                      id="filter-post-category"
                      value={categoryFilter}
                      onChange={(e) => {
                        setCategoryFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Semua Kategori</option>
                      {categories.map((c) => (
                        <option key={c.id} value={String(c.id)}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="filter-post-unit">Unit Penyelenggara</Label>
                    <Select
                      id="filter-post-unit"
                      value={unitFilter}
                      onChange={(e) => {
                        setUnitFilter(e.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Semua Unit</option>
                      {units.map((u) => (
                        <option key={u.id} value={String(u.id)}>
                          [{u.code}] {u.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="filter-post-borang">Bukti Borang</Label>
                    <Select
                      id="filter-post-borang"
                      value={borangFilter}
                      onChange={(e) => {
                        setBorangFilter(e.target.value as '' | 'yes' | 'no');
                        setPage(1);
                      }}
                    >
                      <option value="">Semua Borang</option>
                      <option value="yes">Bukti Borang</option>
                      <option value="no">Non-Borang</option>
                    </Select>
                  </div>
                </div>
              }
            />

            <ServerDataTable
              caption="Tabel Berita & Informasi"
              columns={postColumns}
              data={postRows}
              page={postMeta?.page ?? page}
              limit={postMeta?.limit ?? 20}
              total={postMeta?.total ?? postRows.length}
              isLoading={postsQuery.isPending}
              emptyMessage="Belum ada berita terdaftar."
              onPageChange={setPage}
            />
          </div>
        </div>
      ) : null}

      {/* ======================== TAB 2: CATEGORIES ======================== */}
      {tab === 'categories' ? (
        <Card>
          <CardHeader>
            <CardTitle>Kategori Berita & Publikasi</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {canModerate ? (
              <form
                onSubmit={(e) => void handleCreateCategory(e)}
                className="grid gap-2 sm:grid-cols-4"
              >
                <Input
                  placeholder="Nama kategori (mis: Prestasi Mahasiswa)"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  required
                />
                <Input
                  placeholder="Slug (opsional, otomatis)"
                  value={catSlug}
                  onChange={(e) => setCatSlug(e.target.value)}
                />
                <Select value={catColor} onChange={(e) => setCatColor(e.target.value)}>
                  <option value="blue">Biru</option>
                  <option value="emerald">Hijau</option>
                  <option value="amber">Kuning</option>
                  <option value="rose">Merah</option>
                  <option value="slate">Netral</option>
                </Select>
                <Button type="submit" size="sm" disabled={createCategory.isPending}>
                  <Plus className="h-4 w-4" />
                  <span>Tambah Kategori</span>
                </Button>
              </form>
            ) : null}

            <TableFilterBar
              searchValue={catSearch}
              onSearchChange={(val) => {
                setCatSearch(val);
                setCatPage(1);
              }}
              searchPlaceholder="Cari nama, slug, atau warna kategori..."
              activeFilterCount={(catSearch.trim() ? 1 : 0) + (catColorFilter ? 1 : 0)}
              onReset={() => {
                setCatSearch('');
                setCatColorFilter('');
                setCatPage(1);
              }}
              resultSummary={`${filteredPostCategories.length} dari ${categories.length} kategori`}
              filterModalTitle="Filter Kategori Berita"
              filterModalDescription="Saring kategori berita berdasarkan warna badge."
              filterModalCount={catColorFilter ? 1 : 0}
              filterModalWidthClassName="max-w-md"
              onResetModalFilters={() => {
                setCatColorFilter('');
                setCatPage(1);
              }}
              filterModalContent={
                <div className="space-y-1.5">
                  <Label htmlFor="filter-cat-color">Warna Badge</Label>
                  <Select
                    id="filter-cat-color"
                    value={catColorFilter}
                    onChange={(e) => {
                      setCatColorFilter(e.target.value);
                      setCatPage(1);
                    }}
                  >
                    <option value="">Semua Warna</option>
                    <option value="blue">Biru</option>
                    <option value="emerald">Hijau</option>
                    <option value="amber">Kuning</option>
                    <option value="rose">Merah</option>
                    <option value="slate">Netral</option>
                  </Select>
                </div>
              }
            />

            <ServerDataTable
              caption="Tabel Kategori Berita"
              columns={postCategoryColumns}
              data={pagedPostCategories}
              page={catPage}
              limit={catPageSize}
              total={filteredPostCategories.length}
              isLoading={categoriesQuery.isPending}
              emptyMessage="Tidak ada kategori berita yang sesuai filter."
              onPageChange={setCatPage}
            />

            <FormDialog
              open={editingCat !== null}
              onOpenChange={(open) => {
                if (!open) setEditingCat(null);
              }}
              title="Ubah Kategori Berita"
              widthClassName="max-w-md"
            >
              {editingCat ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setFeedback(null);
                    try {
                      await updateCategory.mutateAsync({
                        id: editingCat.id,
                        input: {
                          name: editingCat.name.trim(),
                          slug: editingCat.slug.trim(),
                          color: editingCat.color,
                        },
                      });
                      setEditingCat(null);
                      setFeedback({ type: 'ok', text: 'Kategori berita berhasil diperbarui.' });
                    } catch (err) {
                      setFeedback({
                        type: 'err',
                        text:
                          err instanceof Error ? err.message : 'Gagal memperbarui kategori berita.',
                      });
                    }
                  }}
                  className="space-y-3"
                >
                  <div className="space-y-1">
                    <Label htmlFor="edit-cat-name">Nama Kategori *</Label>
                    <Input
                      id="edit-cat-name"
                      value={editingCat.name}
                      onChange={(e) =>
                        setEditingCat((prev) => (prev ? { ...prev, name: e.target.value } : null))
                      }
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="edit-cat-slug">Slug URL *</Label>
                    <Input
                      id="edit-cat-slug"
                      value={editingCat.slug}
                      onChange={(e) =>
                        setEditingCat((prev) => (prev ? { ...prev, slug: e.target.value } : null))
                      }
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="edit-cat-color">Warna Badge</Label>
                    <Select
                      id="edit-cat-color"
                      value={editingCat.color}
                      onChange={(e) =>
                        setEditingCat((prev) => (prev ? { ...prev, color: e.target.value } : null))
                      }
                    >
                      <option value="blue">Biru</option>
                      <option value="emerald">Hijau</option>
                      <option value="purple">Ungu</option>
                      <option value="amber">Oranye</option>
                      <option value="rose">Merah</option>
                      <option value="sky">Biru Langit</option>
                    </Select>
                  </div>
                  <div className="flex justify-end gap-2 border-t border-border pt-3">
                    <Button type="button" variant="outline" onClick={() => setEditingCat(null)}>
                      Batal
                    </Button>
                    <Button type="submit" disabled={updateCategory.isPending}>
                      {updateCategory.isPending ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </Button>
                  </div>
                </form>
              ) : null}
            </FormDialog>
          </CardContent>
        </Card>
      ) : null}

      {/* ======================== TAB 3: CMS LANDING PAGE ======================== */}
      {tab === 'cms' && canManageCms ? <CmsLandingSettingsEditor onFeedback={setFeedback} /> : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`Hapus Berita "${deleteTarget?.title ?? ''}"?`}
        description="Berita akan dihapus dari daftar aktif dan portal publik."
        confirmLabel="Hapus Berita"
        destructive
        isLoading={deletePost.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deletePost.mutateAsync(deleteTarget.id);
            if (selectedPostId === deleteTarget.id) setSelectedPostId(null);
            setFeedback({ type: 'ok', text: 'Berita berhasil dihapus.' });
          } finally {
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
