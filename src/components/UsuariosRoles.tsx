import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  createSecondaryAuthClient,
  isSupabaseConfigured,
  PERFILES_TABLE,
  supabase,
} from '../lib/supabase';
import type { UserProfile, UserRole } from '../types/acta';

interface UsuariosRolesProps {
  currentUserId?: string;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const PREVIEW_USERS_STORAGE_KEY = 'sepcon_preview_users_v1';

export function UsuariosRoles({ currentUserId, onNotify }: UsuariosRolesProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Formulario de creación de usuario
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rol, setRol] = useState<'editor' | 'lector'>('editor');
  const [creating, setCreating] = useState(false);

  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      try {
        const raw = localStorage.getItem(PREVIEW_USERS_STORAGE_KEY);
        if (raw) {
          setUsers(JSON.parse(raw) as UserProfile[]);
        } else {
          const initial: UserProfile[] = [
            {
              id: 'preview-admin',
              nombre: 'Administradora SEPCON',
              email: 'admin@ltorres.app',
              rol: 'admin',
              created_at: new Date().toISOString(),
            },
          ];
          localStorage.setItem(PREVIEW_USERS_STORAGE_KEY, JSON.stringify(initial));
          setUsers(initial);
        }
      } catch {
        setUsers([]);
      }
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from(PERFILES_TABLE)
        .select('*')
        .order('created_at', { ascending: true });

      if (error) throw error;
      setUsers((data as UserProfile[]) || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar la lista de usuarios.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = nombre.trim();

    if (!cleanName || !cleanEmail || password.length < 6) {
      onNotify(
        'error',
        'Complete Nombre, Correo válido y una contraseña de al menos 6 caracteres.'
      );
      return;
    }

    setCreating(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const secondaryClient = createSecondaryAuthClient();
        if (!secondaryClient) {
          throw new Error('No se pudo inicializar el cliente secundario de autenticación.');
        }

        const { data: signUpData, error: signUpError } = await secondaryClient.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              nombre: cleanName,
              rol,
            },
          },
        });

        if (signUpError) {
          throw signUpError;
        }

        const newUserId = signUpData.user?.id;
        if (!newUserId) {
          throw new Error(
            'Supabase no devolvió el ID del usuario creado. Verifica si el correo ya estaba registrado.'
          );
        }

        const { error: profileError } = await supabase.from(PERFILES_TABLE).upsert(
          {
            id: newUserId,
            nombre: cleanName,
            email: cleanEmail,
            rol,
          },
          { onConflict: 'id' }
        );

        if (profileError) {
          throw profileError;
        }

        onNotify(
          'success',
          `Usuario "${cleanName}" (${cleanEmail}) creado con rol ${
            rol === 'editor' ? 'Editor' : 'Solo Lectura'
          }.`
        );
      } else {
        const previewUser: UserProfile = {
          id: crypto.randomUUID(),
          nombre: cleanName,
          email: cleanEmail,
          rol,
          created_at: new Date().toISOString(),
        };
        const updated = [...users, previewUser];
        setUsers(updated);
        localStorage.setItem(PREVIEW_USERS_STORAGE_KEY, JSON.stringify(updated));
        onNotify(
          'info',
          `Usuario "${cleanName}" agregado en modo vista previa local.`
        );
      }

      setNombre('');
      setEmail('');
      setPassword('');
      setRol('editor');
      await loadUsers();
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'No se pudo crear el usuario.';
      if (raw.toLowerCase().includes('already registered')) {
        onNotify('error', 'Este correo electrónico ya está registrado en Supabase Auth.');
      } else {
        onNotify('error', `Error creando usuario: ${raw}`);
      }
    } finally {
      setCreating(false);
    }
  };

  const handleChangeRole = async (user: UserProfile, nextRole: 'editor' | 'lector') => {
    if (user.rol === 'admin' || user.rol === nextRole) return;
    setUpdatingId(user.id);

    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase
          .from(PERFILES_TABLE)
          .update({ rol: nextRole })
          .eq('id', user.id);
        if (error) throw error;
      } else {
        const updated = users.map((u) => (u.id === user.id ? { ...u, rol: nextRole } : u));
        setUsers(updated);
        localStorage.setItem(PREVIEW_USERS_STORAGE_KEY, JSON.stringify(updated));
      }

      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, rol: nextRole } : u)));
      onNotify(
        'success',
        `Rol de ${user.nombre || user.email} actualizado a ${
          nextRole === 'editor' ? 'Editor' : 'Solo Lectura'
        }.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al actualizar el rol.';
      onNotify('error', msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteUser = async (user: UserProfile) => {
    if (user.id === currentUserId || user.rol === 'admin') return;
    setUpdatingId(user.id);

    try {
      if (isSupabaseConfigured && supabase) {
        const { error } = await supabase.from(PERFILES_TABLE).delete().eq('id', user.id);
        if (error) throw error;
      } else {
        const updated = users.filter((u) => u.id !== user.id);
        setUsers(updated);
        localStorage.setItem(PREVIEW_USERS_STORAGE_KEY, JSON.stringify(updated));
      }

      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDeleteId(null);
      onNotify('success', `Acceso de "${user.nombre || user.email}" eliminado de perfiles.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al eliminar usuario.';
      onNotify('error', msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const formatRoleLabel = (r: UserRole) => {
    if (r === 'admin') return 'Administradora';
    if (r === 'editor') return 'Editor';
    return 'Solo Lectura';
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Tarjeta de creación de usuarios */}
      <div className="bg-white border border-[#003366]/15 rounded-lg shadow-xs overflow-hidden">
        <div className="bg-[#003366] text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-4 h-4 text-[#EBF3FA]" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wide">
                Registrar Nuevo Usuario Autorizado
              </h2>
              <p className="text-xs text-[#EBF3FA]/80">
                Crea credenciales privadas en Supabase Auth sin cerrar tu sesión de administradora.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleCreateUser} className="p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3 flex flex-col gap-1.5">
            <label htmlFor="new-user-name" className="text-xs font-bold text-[#003366]">
              Nombre Completo
            </label>
            <input
              id="new-user-name"
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Carlos Gutiérrez"
              className="px-3 py-2 text-xs border border-[#0066B3]/35 rounded-md focus:outline-none focus:border-[#003366]"
            />
          </div>

          <div className="md:col-span-3 flex flex-col gap-1.5">
            <label htmlFor="new-user-email" className="text-xs font-bold text-[#003366]">
              Correo Electrónico
            </label>
            <input
              id="new-user-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@sepcon.net"
              className="px-3 py-2 text-xs border border-[#0066B3]/35 rounded-md focus:outline-none focus:border-[#003366]"
            />
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label htmlFor="new-user-password" className="text-xs font-bold text-[#003366]">
              Contraseña Inicial
            </label>
            <div className="relative">
              <input
                id="new-user-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mín. 6 caracteres"
                className="w-full pl-3 pr-8 py-2 text-xs border border-[#0066B3]/35 rounded-md focus:outline-none focus:border-[#003366]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#003366] cursor-pointer"
                aria-label="Mostrar u ocultar contraseña"
              >
                {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="md:col-span-2 flex flex-col gap-1.5">
            <label htmlFor="new-user-role" className="text-xs font-bold text-[#003366]">
              Rol Asignado
            </label>
            <select
              id="new-user-role"
              value={rol}
              onChange={(e) => setRol(e.target.value as 'editor' | 'lector')}
              className="px-3 py-2 text-xs font-semibold bg-[#EBF3FA] text-[#002244] border border-[#0066B3]/35 rounded-md focus:outline-none focus:border-[#003366]"
            >
              <option value="editor">Editor</option>
              <option value="lector">Solo Lectura</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#003366] hover:bg-[#004488] disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {creating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              {creating ? 'Creando...' : 'Crear Usuario'}
            </button>
          </div>
        </form>
      </div>

      {/* Lista de usuarios registrados */}
      <div className="bg-white border border-[#003366]/15 rounded-lg shadow-xs overflow-hidden">
        <div className="bg-[#EBF3FA] border-b border-[#0066B3]/25 px-5 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#003366]" />
            <h3 className="text-xs font-bold uppercase tracking-wide text-[#003366]">
              Usuarios Registrados ({users.length})
            </h3>
          </div>

          <button
            type="button"
            onClick={loadUsers}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#003366] bg-white hover:bg-slate-50 border border-[#0066B3]/30 rounded transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>

        {errorMsg && (
          <div className="m-4 flex items-start gap-2 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading && users.length === 0 ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-[#0066B3]" />
            <span>Cargando usuarios desde perfiles_usuarios...</span>
          </div>
        ) : users.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Aún no hay usuarios registrados en <code className="font-mono">perfiles_usuarios</code>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F4F7FA] border-b border-[#003366]/15 text-[#003366] uppercase text-[10px] font-bold">
                  <th className="py-2.5 px-5">Nombre</th>
                  <th className="py-2.5 px-4">Correo Electrónico</th>
                  <th className="py-2.5 px-4">Rol Actual</th>
                  <th className="py-2.5 px-4">Cambiar Rol</th>
                  <th className="py-2.5 px-5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {users.map((user) => {
                  const isAdmin = user.rol === 'admin';
                  const isSelf = user.id === currentUserId;
                  const isBusy = updatingId === user.id;

                  return (
                    <tr key={user.id} className="hover:bg-[#EBF3FA]/40 transition-colors">
                      <td className="py-3 px-5 font-bold text-[#002244]">
                        {user.nombre || 'Sin nombre'}
                        {isSelf && (
                          <span className="ml-2 text-[10px] font-semibold text-[#0066B3]">
                            (Tú)
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                        {user.email}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 font-bold text-[11px] ${
                            isAdmin
                              ? 'text-[#003366]'
                              : user.rol === 'editor'
                                ? 'text-[#0066B3]'
                                : 'text-slate-600'
                          }`}
                        >
                          {isAdmin && <ShieldCheck className="w-3.5 h-3.5" />}
                          {formatRoleLabel(user.rol)}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {isAdmin ? (
                          <span className="text-[11px] text-slate-400">Rol fijo de sistema</span>
                        ) : (
                          <div className="inline-flex items-center gap-1 p-0.5 bg-[#EBF3FA] rounded border border-[#0066B3]/25">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleChangeRole(user, 'editor')}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                                user.rol === 'editor'
                                  ? 'bg-[#003366] text-white'
                                  : 'text-[#002244] hover:bg-white/70'
                              }`}
                            >
                              Editor
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleChangeRole(user, 'lector')}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors cursor-pointer ${
                                user.rol === 'lector'
                                  ? 'bg-[#003366] text-white'
                                  : 'text-[#002244] hover:bg-white/70'
                              }`}
                            >
                              Solo Lectura
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        {isAdmin || isSelf ? (
                          <span className="text-[11px] text-slate-400">Protegido</span>
                        ) : confirmDeleteId === user.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteUser(user)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold text-white bg-red-700 hover:bg-red-800 rounded cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(user.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 border border-red-200 rounded transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Eliminar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
