import React, { useState, useEffect, useCallback } from 'react';
import {
  Tag,
  Search,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AdminPagination } from '../../../components/admin/AdminPagination';
import { extractPaginatedList } from '../../../lib/adminPagination';
import {
  adminApi,
  type AdminSkillItem,
  type AdminPaginationMeta,
} from '../../../lib/adminApi';

interface SkillsTabProps {
  skills?: AdminSkillItem[];
  isLoading?: boolean;
  onCreateSkill?: (data: { name: string }) => Promise<void>;
  onUpdateSkill?: (id: string, data: { name?: string }) => Promise<void>;
  onDeleteSkill?: (id: string) => Promise<void>;
}

const DEFAULT_META: AdminPaginationMeta = {
  current: 1,
  pageSize: 15,
  pages: 1,
  total: 0,
};

export const SkillsTab: React.FC<SkillsTabProps> = ({
  skills: initialSkills,
  isLoading: initialLoading,
  onCreateSkill: externalCreate,
  onUpdateSkill: externalUpdate,
  onDeleteSkill: externalDelete,
}) => {
  const { accessToken } = useAuth();
  const { success, error } = useToast();

  const isControlled = initialSkills !== undefined;
  const [skills, setSkills] = useState<AdminSkillItem[]>(initialSkills || []);
  const [meta, setMeta] = useState<AdminPaginationMeta>(DEFAULT_META);
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isLoading, setIsLoading] = useState<boolean>(
    initialLoading !== undefined ? initialLoading : !initialSkills,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<AdminSkillItem | null>(null);
  const [skillName, setSkillName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [deleteModalSkill, setDeleteModalSkill] = useState<AdminSkillItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchSkills = useCallback(async () => {
    if (isControlled) return;
    try {
      setIsLoading(true);
      const res = await adminApi.getSkills({
        current: page,
        pageSize: 15,
        name: debouncedSearch || undefined,
      });
      const normalized = extractPaginatedList(res, page, 15);
      setSkills(normalized.result);
      setMeta(normalized.meta);
    } catch (err: any) {
      console.error('Failed to load skills', err);
      error(err.message || 'Không thể tải từ điển kỹ năng');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [isControlled, page, debouncedSearch, error]);

  useEffect(() => {
    if (initialSkills !== undefined) {
      setSkills(initialSkills);
      return;
    }
    fetchSkills();
  }, [initialSkills, fetchSkills]);

  const handleCreateSkill = async (data: { name: string }) => {
    if (externalCreate) {
      await externalCreate(data);
      return;
    }
    if (!accessToken) return;
    try {
      await adminApi.createSkill(accessToken, data);
      success('Đã thêm kỹ năng mới vào từ điển');
      fetchSkills();
    } catch (err: any) {
      error(err.message || 'Thêm kỹ năng thất bại');
      throw err;
    }
  };

  const handleUpdateSkill = async (id: string, data: { name?: string }) => {
    if (externalUpdate) {
      await externalUpdate(id, data);
      return;
    }
    if (!accessToken) return;
    try {
      await adminApi.updateSkill(accessToken, id, data);
      success('Đã cập nhật kỹ năng');
      fetchSkills();
    } catch (err: any) {
      error(err.message || 'Cập nhật kỹ năng thất bại');
      throw err;
    }
  };

  const handleDeleteSkill = async (id: string) => {
    if (externalDelete) {
      await externalDelete(id);
      return;
    }
    if (!accessToken) return;
    try {
      await adminApi.deleteSkill(accessToken, id);
      success('Đã xóa kỹ năng khỏi hệ thống');
      fetchSkills();
    } catch (err: any) {
      error(err.message || 'Xóa kỹ năng thất bại');
      throw err;
    }
  };

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    fetchSkills();
  };

  const filteredSkills = isControlled
    ? skills.filter((s) =>
        s.name.toLowerCase().includes(searchTerm.toLowerCase()),
      )
    : skills;

  const handleOpenCreateModal = () => {
    setEditingSkill(null);
    setSkillName('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (skill: AdminSkillItem) => {
    setEditingSkill(skill);
    setSkillName(skill.name);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = skillName.trim();
    if (!trimmed) return;
    try {
      setIsSubmitting(true);
      if (editingSkill) {
        await handleUpdateSkill(editingSkill._id, { name: trimmed });
      } else {
        await handleCreateSkill({ name: trimmed });
      }
      setIsModalOpen(false);
    } catch {
      // Error toast is already displayed by the handler.
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading && skills.length === 0) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="h-96 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên kỹ năng..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-xs text-slate-800 placeholder-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          />
        </div>

        {/* Refresh & Add Button */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`} />
            <span className="hidden sm:inline">Làm mới</span>
          </button>

          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Thêm Kỹ Năng
          </button>
        </div>
      </div>

      {/* Skills Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <th className="py-3.5 px-4 font-bold">Tên kỹ năng (Skill)</th>
                <th className="py-3.5 px-4 font-bold">Ngày tạo</th>
                <th className="py-3.5 px-4 text-right font-bold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSkills.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-12 text-center text-slate-400">
                    Không tìm thấy kỹ năng nào phù hợp
                  </td>
                </tr>
              ) : (
                filteredSkills.map((skill) => (
                  <tr
                    key={skill._id}
                    className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light">
                          <Tag className="h-3.5 w-3.5" />
                        </div>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {skill.name}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                      {new Date(skill.createdAt).toLocaleDateString('vi-VN')}
                    </td>

                    <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(skill)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 transition cursor-pointer"
                      >
                        <Edit2 className="h-3 w-3" />
                        Sửa
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteModalSkill(skill)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 transition cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Xóa
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!isControlled && (
          <AdminPagination
            meta={meta}
            itemLabel="kỹ năng"
            disabled={isLoading}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        )}
      </div>

      {/* Modal Add / Edit Skill */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Tag className="h-5 w-5 text-primary" />
              {editingSkill ? 'Chỉnh Sửa Kỹ Năng' : 'Thêm Kỹ Năng Chuẩn Mới'}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Tên kỹ năng được tự động chuẩn hóa chữ in hoa cho hệ thống tìm kiếm và gợi ý
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Tên kỹ năng *
                </label>
                <input
                  type="text"
                  required
                  value={skillName}
                  onChange={(e) => setSkillName(e.target.value)}
                  placeholder="VD: REACTJS, NESTJS, DOCKER..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl px-4 py-2 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-primary px-5 py-2 font-bold text-white shadow-md shadow-primary/25 hover:bg-primary-dark disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Đang lưu...' : editingSkill ? 'Lưu Thay Đổi' : 'Tạo Kỹ Năng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Delete Skill */}
      {deleteModalSkill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-black text-rose-600 flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              Xác Nhận Xóa Kỹ Năng
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Bạn có chắc muốn xóa kỹ năng <strong>{deleteModalSkill.name}</strong> khỏi từ điển hệ thống?
            </p>
            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteModalSkill(null)}
                className="rounded-xl px-4 py-2 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={async () => {
                  try {
                    setIsDeleting(true);
                    await handleDeleteSkill(deleteModalSkill._id);
                    setDeleteModalSkill(null);
                  } finally {
                    setIsDeleting(false);
                  }
                }}
                className="rounded-xl bg-rose-600 px-5 py-2 font-bold text-white shadow-md shadow-rose-600/25 hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? 'Đang xóa...' : 'Xác Nhận Xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
