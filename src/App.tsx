import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  FilePlus2,
  History,
  Info,
  Loader2,
  LogOut,
  Users,
  XCircle,
} from 'lucide-react';
import { ACTAS_TABLE, isSupabaseConfigured, PERFILES_TABLE, supabase } from './lib/supabase';
import {
  type ActaDevolucion,
  createDefaultActa,
  type UserProfile,
  type UserRole,
} from './types/acta';
import { AuthScreen } from './components/AuthScreen';
import { SupabaseNotice } from './components/SupabaseNotice';
import { ActaDocument } from './components/ActaDocument';
import { HistorialActas } from './components/HistorialActas';
import { UsuariosRoles } from './components/UsuariosRoles';
import { SepconLogo } from './components/CorporateLogos';

const LOCAL_PREVIEW_STORAGE_KEY = 'sepcon_actas_preview_v1';

type AppTab = 'editor' | 'historial' | 'usuarios';

interface ToastState {
  type: 'success' | 'error' | 'info';
  message: string;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const [previewRole, setPreviewRole] = useState<UserRole>('admin');
  const [activeTab, setActiveTab] = useState<AppTab>('editor');
  const [readerOpenedActa, setReaderOpenedActa] = useState(false);

  const [acta, setActa] = useState<ActaDevolucion>(() => createDefaultActa());
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [localActas, setLocalActas] = useState<ActaDevolucion[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_PREVIEW_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ActaDevolucion[]) : [];
    } catch {
      return [];
    }
  });

  const effectiveRole: UserRole = isSupabaseConfigured
    ? userProfile?.rol || 'lector'
    : previewRole;

  const isAdmin = effectiveRole === 'admin';
  const isReader = effectiveRole === 'lector';

  const showToast = (type: ToastState['type'], message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const resolveUserProfile = useCallback(async (currentSession: Session) => {
    const client = supabase;
    if (!client) return;

    const user = currentSession.user;
    const email = user.email || '';

    try {
      const { data: existingProfile, error: fetchError } = await client
        .from(PERFILES_TABLE)
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (fetchError) throw fetchError;

      if (existingProfile) {
        const profile = existingProfile as UserProfile;
        setUserProfile(profile);
        setAuthError(null);
        if (profile.rol === 'lector') {
          setActiveTab('historial');
          setReaderOpenedActa(false);
        }
        return;
      }

      // Si aún no está en perfiles_usuarios: comprobar si ya existe alguna cuenta administradora
      const { data: existingAdmins, error: adminCheckError } = await client
        .from(PERFILES_TABLE)
        .select('id')
        .eq('rol', 'admin')
        .limit(1);

      if (adminCheckError) throw adminCheckError;

      if (!existingAdmins || existingAdmins.length === 0) {
        // Primera cuenta administradora: auto-registrar como 'admin'
        const defaultName =
          (typeof user.user_metadata?.nombre === 'string' && user.user_metadata.nombre) ||
          (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name) ||
          (typeof user.user_metadata?.name === 'string' && user.user_metadata.name) ||
          email.split('@')[0] ||
          'Administradora';

        const newAdminProfile: UserProfile = {
          id: user.id,
          nombre: defaultName,
          email,
          rol: 'admin',
        };

        const { data: inserted, error: insertError } = await client
          .from(PERFILES_TABLE)
          .insert(newAdminProfile)
          .select()
          .single();

        if (insertError) throw insertError;
        setUserProfile(inserted as UserProfile);
        setAuthError(null);
        return;
      }

      // Ya existe administradora pero este usuario no tiene perfil (o fue eliminado)
      await client.auth.signOut();
      setSession(null);
      setUserProfile(null);
      setAuthError(
        'Tu cuenta no tiene un perfil activo asignado. Solicita acceso a la administradora.'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error verificando permisos en perfiles_usuarios.';
      setAuthError(msg);
    }
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    client.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const nextSession = data.session ?? null;
      setSession(nextSession);
      if (nextSession) {
        await resolveUserProfile(nextSession);
        if (nextSession.user?.email) {
          setActa((prev) =>
            prev.creado_por_email
              ? prev
              : { ...prev, creado_por_email: nextSession.user.email || '' }
          );
        }
      }
      if (mounted) setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange(async (_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) {
        setAuthLoading(true);
        await resolveUserProfile(nextSession);
        if (nextSession.user?.email) {
          setActa((prev) =>
            prev.creado_por_email
              ? prev
              : { ...prev, creado_por_email: nextSession.user.email || '' }
          );
        }
        setAuthLoading(false);
      } else {
        setUserProfile(null);
        setAuthLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [resolveUserProfile]);

  const handlePreviewRoleChange = (nextRole: UserRole) => {
    setPreviewRole(nextRole);
    if (nextRole === 'lector') {
      setActiveTab('historial');
      setReaderOpenedActa(false);
    } else if (nextRole === 'editor' && activeTab === 'usuarios') {
      setActiveTab('editor');
    }
  };

  const handleSaveActa = async () => {
    if (isReader) {
      showToast('error', 'Tu rol es Solo Lectura y no tiene permisos para guardar.');
      return;
    }

    if (!acta.numero_registro.trim()) {
      showToast('error', 'Ingrese el N° de Registro de Devolución antes de guardar.');
      return;
    }

    setSaving(true);
    try {
      if (isSupabaseConfigured && supabase) {
        const userEmail = session?.user?.email || acta.creado_por_email || '';
        const userId = session?.user?.id || acta.creado_por_id;

        const payload = {
          codigo_formato: acta.codigo_formato,
          fecha_formato: acta.fecha_formato,
          cliente: acta.cliente,
          proyecto: acta.proyecto,
          proveedor: acta.proveedor,
          fecha: acta.fecha,
          documento_devolucion: acta.documento_devolucion,
          numero_registro: acta.numero_registro,
          almacen_destino: acta.almacen_destino,
          cc: acta.cc,
          cc_descripcion: acta.cc_descripcion,
          area: acta.area,
          orden_compra: acta.orden_compra,
          documento_referencia: acta.documento_referencia,
          guia_remision: acta.guia_remision,
          items: acta.items,
          comentarios: acta.comentarios,
          fotos: acta.fotos,
          pdfs: acta.pdfs,
          firmas: acta.firmas,
          creado_por_id: userId,
          creado_por_email: userEmail,
          updated_at: new Date().toISOString(),
        };

        if (acta.id) {
          const { data, error } = await supabase
            .from(ACTAS_TABLE)
            .update(payload)
            .eq('id', acta.id)
            .select()
            .single();
          if (error) throw error;
          setActa(data as ActaDevolucion);
          showToast('success', `Acta ${acta.numero_registro} actualizada en Supabase.`);
        } else {
          const { data, error } = await supabase
            .from(ACTAS_TABLE)
            .insert(payload)
            .select()
            .single();
          if (error) throw error;
          setActa(data as ActaDevolucion);
          showToast('success', `Acta ${acta.numero_registro} guardada globalmente en Supabase.`);
        }
      } else {
        const nowIso = new Date().toISOString();
        const savedLocal: ActaDevolucion = {
          ...acta,
          id: acta.id || crypto.randomUUID(),
          creado_por_email: acta.creado_por_email || 'vista.previa@local',
          created_at: acta.created_at || nowIso,
          updated_at: nowIso,
        };
        const updatedList = acta.id
          ? localActas.map((item) => (item.id === acta.id ? savedLocal : item))
          : [savedLocal, ...localActas];

        setLocalActas(updatedList);
        setActa(savedLocal);
        try {
          localStorage.setItem(LOCAL_PREVIEW_STORAGE_KEY, JSON.stringify(updatedList));
        } catch {
          // Ignorar límite de cuota local
        }
        showToast(
          'info',
          `Acta ${savedLocal.numero_registro} guardada en vista previa local (configure Supabase para almacenamiento global).`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al guardar.';
      showToast('error', `No se pudo guardar el acta: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleNewActa = () => {
    if (isReader) return;
    setActa(createDefaultActa(session?.user?.email));
    setActiveTab('editor');
    showToast('info', 'Formulario reiniciado para una nueva Acta de Devolución.');
  };

  const handleOpenActaFromHistory = (selected: ActaDevolucion) => {
    setActa(selected);
    if (isReader) {
      setReaderOpenedActa(true);
    }
    setActiveTab('editor');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
    setUserProfile(null);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#040914] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-sky-200">
          <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
          <span>Verificando credenciales y permisos...</span>
        </div>
      </div>
    );
  }

  if (isSupabaseConfigured && (!session || !userProfile)) {
    return <AuthScreen onAuthenticated={() => {}} externalError={authError} />;
  }

  const roleBadgeLabel =
    effectiveRole === 'admin'
      ? 'Admin'
      : effectiveRole === 'editor'
        ? 'Editor'
        : 'Solo Lectura';

  return (
    <div className="min-h-screen bg-[#F4F7FA] flex flex-col">
      {/* Barra superior de navegación (oculta en impresión) */}
      <header className="no-print bg-[#003366] text-white border-b border-[#002244] sticky top-0 z-40">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Zona 1: Marca */}
          <div className="flex items-center gap-3 shrink-0">
            <SepconLogo className="h-8 w-auto" />
            <span className="hidden sm:inline-block text-sm font-bold tracking-tight text-white whitespace-nowrap">
              Actas de Devolución de Materiales
            </span>
          </div>

          {/* Zona 2: Pestañas según rol */}
          <nav className="flex items-center gap-1.5 bg-[#002244]/60 p-1 rounded-md">
            {!isReader && (
              <button
                type="button"
                onClick={() => setActiveTab('editor')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'editor'
                    ? 'bg-[#0066B3] text-white shadow-xs'
                    : 'text-[#EBF3FA]/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Formulario de Acta
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setActiveTab('historial');
                setReaderOpenedActa(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'historial'
                  ? 'bg-[#0066B3] text-white shadow-xs'
                  : 'text-[#EBF3FA]/80 hover:text-white hover:bg-white/10'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Historial de Actas
            </button>

            {isReader && readerOpenedActa && (
              <button
                type="button"
                onClick={() => setActiveTab('editor')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'editor'
                    ? 'bg-[#0066B3] text-white shadow-xs'
                    : 'text-[#EBF3FA]/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Vista de Acta
              </button>
            )}

            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('usuarios')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                  activeTab === 'usuarios'
                    ? 'bg-[#0066B3] text-white shadow-xs'
                    : 'text-[#EBF3FA]/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Usuarios y Roles
              </button>
            )}
          </nav>

          {/* Zona 3: Usuario / Rol / Sesión */}
          <div className="flex items-center gap-3 shrink-0">
            {session?.user?.email ? (
              <div className="flex items-center gap-3">
                <div className="hidden md:flex items-center gap-1.5 text-xs text-[#EBF3FA] truncate max-w-[260px]">
                  <span className="font-semibold text-white truncate">
                    {userProfile?.nombre || session.user.email}
                  </span>
                  <span aria-hidden="true" className="text-sky-300/60">
                    ·
                  </span>
                  <span className="text-sky-200 font-medium">{roleBadgeLabel}</span>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Salir
                </button>
              </div>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs text-[#EBF3FA]/90 whitespace-nowrap">
                <ClipboardList className="w-3.5 h-3.5" />
                Vista Previa · {roleBadgeLabel}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Contenedor principal */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-3 sm:px-6 py-4 flex flex-col gap-4 print:p-0 print:max-w-full">
        {/* Aviso si faltan las variables de entorno de Supabase */}
        {!isSupabaseConfigured && (
          <SupabaseNotice
            previewRole={previewRole}
            onPreviewRoleChange={handlePreviewRoleChange}
          />
        )}

        {/* Notificación flotante */}
        {toast && (
          <div
            className={`no-print flex items-center justify-between gap-3 px-4 py-2.5 rounded-md border text-xs font-medium shadow-xs ${
              toast.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : toast.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-[#EBF3FA] border-[#0066B3]/30 text-[#002244]'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              )}
              {toast.type === 'error' && <XCircle className="w-4 h-4 text-red-700 shrink-0" />}
              {toast.type === 'info' && <Info className="w-4 h-4 text-[#0066B3] shrink-0" />}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-current opacity-60 hover:opacity-100 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {activeTab === 'usuarios' && isAdmin ? (
          <UsuariosRoles currentUserId={session?.user?.id} onNotify={showToast} />
        ) : activeTab === 'editor' && (!isReader || readerOpenedActa) ? (
          <ActaDocument
            acta={acta}
            onChange={setActa}
            onSave={handleSaveActa}
            onNewActa={handleNewActa}
            onBackToHistory={
              isReader
                ? () => {
                    setActiveTab('historial');
                    setReaderOpenedActa(false);
                  }
                : undefined
            }
            readOnly={isReader}
            saving={saving}
            onNotify={showToast}
          />
        ) : (
          <HistorialActas onOpenActa={handleOpenActaFromHistory} localActas={localActas} />
        )}
      </main>
    </div>
  );
}
