import { useState } from 'react';
import { AlertTriangle, Check, Copy, Database, X } from 'lucide-react';
import { SUPABASE_SETUP_SQL } from '../lib/supabase';

import type { UserRole } from '../types/acta';

interface SupabaseNoticeProps {
  compact?: boolean;
  previewRole?: UserRole;
  onPreviewRoleChange?: (role: UserRole) => void;
}

export function SupabaseNotice({
  compact = false,
  previewRole,
  onPreviewRoleChange,
}: SupabaseNoticeProps) {
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <>
      <div
        className={`no-print border border-[#0066B3]/35 bg-[#EBF3FA] text-[#002244] rounded-md ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-xs sm:text-sm'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#0066B3] shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-[#003366]">
                Supabase no configurado — Modo Vista Previa Local activo
              </p>
              <p className="text-[#002244]/85 mt-0.5 leading-relaxed">
                Para activar autenticación privada, roles y almacenamiento global, agrega{' '}
                <code className="font-mono bg-white/80 px-1 py-0.5 rounded border border-[#0066B3]/20 text-[11px]">
                  VITE_SUPABASE_URL
                </code>{' '}
                y{' '}
                <code className="font-mono bg-white/80 px-1 py-0.5 rounded border border-[#0066B3]/20 text-[11px]">
                  VITE_SUPABASE_ANON_KEY
                </code>{' '}
                en tus variables de entorno.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {previewRole && onPreviewRoleChange && (
              <div className="flex items-center gap-1.5 bg-white/80 px-2 py-1 rounded border border-[#0066B3]/25 text-[11px]">
                <span className="font-bold text-[#003366]">Simular rol:</span>
                <select
                  value={previewRole}
                  onChange={(e) => onPreviewRoleChange(e.target.value as UserRole)}
                  className="font-semibold text-[#002244] bg-transparent focus:outline-none cursor-pointer"
                >
                  <option value="admin">Admin</option>
                  <option value="editor">Editor</option>
                  <option value="lector">Solo Lectura</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#003366] hover:bg-[#004488] rounded transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              Ver guía SQL y Bucket
            </button>
          </div>
        </div>
      </div>

      {showGuide && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl border border-[#003366]/20 w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="bg-[#003366] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4" />
                <h3 className="text-sm font-bold">
                  Configuración de Supabase (Auth, Tabla y Storage)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="text-white/80 hover:text-white p-1"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex flex-col gap-4 text-xs text-[#002244]">
              <div className="bg-[#EBF3FA] border border-[#0066B3]/25 rounded p-3 space-y-1.5">
                <p className="font-bold text-[#003366]">1. Variables de entorno requeridas (.env)</p>
                <pre className="font-mono text-[11px] bg-white p-2.5 rounded border border-[#0066B3]/20 overflow-x-auto">
{`VITE_SUPABASE_URL="https://tu-proyecto.supabase.co"
VITE_SUPABASE_ANON_KEY="tu-anon-key-publica"`}
                </pre>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-[#003366]">
                    2. Ejecutar en Supabase SQL Editor (crea tabla "actas_devolucion" y bucket "actas-archivos")
                  </p>
                  <button
                    type="button"
                    onClick={handleCopySql}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold bg-[#EBF3FA] text-[#003366] hover:bg-[#D8E8F7] rounded border border-[#0066B3]/25"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copiado' : 'Copiar SQL'}
                  </button>
                </div>
                <pre className="font-mono text-[11px] bg-slate-950 text-slate-100 p-3.5 rounded overflow-x-auto max-h-72 leading-relaxed">
                  {SUPABASE_SETUP_SQL}
                </pre>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#003366] hover:bg-[#004488] rounded"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
