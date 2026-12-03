import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Printer,
  Save,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  type ActaDevolucion,
  type ActaFoto,
  type ActaItem,
  type ActaPdf,
  createEmptyItem,
} from '../types/acta';
import { isSupabaseConfigured, STORAGE_BUCKET, supabase } from '../lib/supabase';
import { PluspetrolLogo, SepconLogo } from './CorporateLogos';
import { SignatureBlock } from './SignaturePad';
import { BulkImportModal } from './BulkImportModal';
import { ActaPrintPages } from './ActaPrintPages';

interface ActaDocumentProps {
  acta: ActaDevolucion;
  onChange: (next: ActaDevolucion) => void;
  onSave: () => Promise<void>;
  onNewActa: () => void;
  onBackToHistory?: () => void;
  readOnly?: boolean;
  saving: boolean;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
}

function formatBytes(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ActaDocument({
  acta,
  onChange,
  onSave,
  onNewActa,
  onBackToHistory,
  readOnly = false,
  saving,
  onNotify,
}: ActaDocumentProps) {
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [uploadingPdfs, setUploadingPdfs] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<ActaFoto | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [previewPaginated, setPreviewPaginated] = useState(false);

  const totalPrintPages = Math.max(1, Math.ceil(acta.items.length / 10));

  const updateField = <K extends keyof ActaDevolucion>(key: K, value: ActaDevolucion[K]) => {
    if (readOnly) return;
    onChange({ ...acta, [key]: value });
  };

  const updateItem = (id: string, field: keyof ActaItem, value: string | number) => {
    if (readOnly) return;
    const updated = acta.items.map((row) => (row.id === id ? { ...row, [field]: value } : row));
    onChange({ ...acta, items: updated });
  };

  const handleAddRows = (count: number) => {
    if (readOnly) return;
    const newRows: ActaItem[] = [];
    for (let i = 0; i < count; i++) {
      const nextNum = acta.items.length + i + 1;
      const newRow = createEmptyItem(nextNum);
      if (acta.orden_compra) newRow.oc = acta.orden_compra;
      if (acta.proveedor) newRow.proveedor = acta.proveedor;
      newRows.push(newRow);
    }
    onChange({ ...acta, items: [...acta.items, ...newRows] });
  };

  const handleRemoveRow = (id: string) => {
    if (readOnly) return;
    const filtered = acta.items
      .filter((row) => row.id !== id)
      .map((row, idx) => ({ ...row, item: idx + 1 }));
    onChange({ ...acta, items: filtered });
  };

  const handleBulkImport = (
    importedRows: Omit<ActaItem, 'id' | 'item'>[],
    mode: 'append' | 'replace'
  ) => {
    if (readOnly) return;
    const baseItems = mode === 'replace' ? [] : acta.items;
    const combined: ActaItem[] = [
      ...baseItems,
      ...importedRows.map((row) => ({
        ...row,
        id: crypto.randomUUID(),
        item: 0,
      })),
    ].map((row, idx) => ({
      ...row,
      item: idx + 1,
    }));

    onChange({ ...acta, items: combined });
    setShowBulkModal(false);
    onNotify(
      'success',
      `Se importaron ${importedRows.length} ítem(s). Total actual: ${combined.length} materiales (${Math.max(
        1,
        Math.ceil(combined.length / 10)
      )} hoja(s) al imprimir).`
    );
  };

  const uploadFileToSupabase = async (
    file: File,
    folder: 'fotos' | 'pdfs'
  ): Promise<{ url: string; path?: string }> => {
    if (isSupabaseConfigured && supabase) {
      const safeReg = sanitizeFileName(acta.numero_registro || 'SIN-REG');
      const safeName = sanitizeFileName(file.name);
      const storagePath = `${folder}/${safeReg}_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 7)}_${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from(STORAGE_BUCKET)
        .upload(storagePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type || undefined,
        });

      if (uploadError) {
        throw uploadError;
      }

      const { data: publicData } = supabase.storage
        .from(STORAGE_BUCKET)
        .getPublicUrl(storagePath);

      return { url: publicData.publicUrl, path: storagePath };
    }

    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer el archivo localmente.'));
      reader.readAsDataURL(file);
    });
    return { url: dataUrl };
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploadingPhotos(true);
    try {
      const uploaded: ActaFoto[] = [];
      for (const file of files) {
        const res = await uploadFileToSupabase(file, 'fotos');
        uploaded.push({
          id: crypto.randomUUID(),
          name: file.name,
          url: res.url,
          path: res.path,
        });
      }
      onChange({ ...acta, fotos: [...acta.fotos, ...uploaded] });
      onNotify(
        'success',
        isSupabaseConfigured
          ? `${uploaded.length} fotografía(s) subida(s) a Supabase Storage.`
          : `${uploaded.length} fotografía(s) cargada(s) en vista previa local.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al subir fotografías.';
      onNotify('error', `Error subiendo fotos: ${msg}`);
    } finally {
      setUploadingPhotos(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = async (photo: ActaFoto) => {
    if (readOnly) return;
    if (isSupabaseConfigured && supabase && photo.path) {
      await supabase.storage.from(STORAGE_BUCKET).remove([photo.path]);
    }
    onChange({
      ...acta,
      fotos: acta.fotos.filter((f) => f.id !== photo.id),
    });
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setUploadingPdfs(true);
    try {
      const uploaded: ActaPdf[] = [];
      for (const file of files) {
        const res = await uploadFileToSupabase(file, 'pdfs');
        uploaded.push({
          id: crypto.randomUUID(),
          name: file.name,
          url: res.url,
          path: res.path,
          size: file.size,
          uploadedAt: new Date().toISOString(),
        });
      }
      onChange({ ...acta, pdfs: [...acta.pdfs, ...uploaded] });
      onNotify(
        'success',
        isSupabaseConfigured
          ? `${uploaded.length} PDF(s) subido(s) al bucket "${STORAGE_BUCKET}".`
          : `${uploaded.length} PDF(s) adjuntado(s) en vista previa local.`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al subir PDF.';
      onNotify('error', `Error subiendo PDF: ${msg}`);
    } finally {
      setUploadingPdfs(false);
      if (pdfInputRef.current) pdfInputRef.current.value = '';
    }
  };

  const handleRemovePdf = async (pdf: ActaPdf) => {
    if (readOnly) return;
    if (isSupabaseConfigured && supabase && pdf.path) {
      await supabase.storage.from(STORAGE_BUCKET).remove([pdf.path]);
    }
    onChange({
      ...acta,
      pdfs: acta.pdfs.filter((p) => p.id !== pdf.id),
    });
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Barra de herramientas superior (oculta al imprimir) */}
      <div className="no-print bg-white border border-[#003366]/15 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#002244]">
          {onBackToHistory && (
            <button
              type="button"
              onClick={onBackToHistory}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#003366] bg-[#EBF3FA] hover:bg-[#D8E8F7] rounded transition-colors cursor-pointer mr-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Volver al Historial
            </button>
          )}

          <span className="font-bold text-[#003366]">
            {readOnly
              ? `Visualizando Registro ${acta.numero_registro || 'Sin N°'}`
              : acta.id
                ? `Editando Registro ${acta.numero_registro || 'Sin N°'}`
                : 'Nueva Acta de Devolución'}
          </span>

          {readOnly && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600">
              · <Lock className="w-3 h-3" /> Solo Lectura
            </span>
          )}

          <span className="text-slate-300">|</span>
          <span className="text-slate-600 tabular-nums">
            {acta.items.length} ítem(s) · {totalPrintPages} hoja(s) A4 al imprimir
          </span>
          {acta.creado_por_email && (
            <>
              <span className="text-slate-300">|</span>
              <span className="text-slate-600">
                Creado por: <strong className="text-[#002244]">{acta.creado_por_email}</strong>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <button
              type="button"
              onClick={onNewActa}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#003366] bg-[#EBF3FA] hover:bg-[#D8E8F7] border border-[#0066B3]/25 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva Acta
            </button>
          )}

          <button
            type="button"
            onClick={() => setPreviewPaginated((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              previewPaginated
                ? 'bg-[#0066B3] text-white border-[#0066B3]'
                : 'bg-white text-[#003366] hover:bg-[#EBF3FA] border-[#0066B3]/35'
            }`}
          >
            {previewPaginated ? (
              <Pencil className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-[#0066B3]" />
            )}
            {previewPaginated
              ? readOnly
                ? 'Vista Completa'
                : 'Volver a Edición'
              : `Vista Previa PDF (${totalPrintPages} pág.)`}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#002244] bg-white hover:bg-slate-50 border border-[#003366]/30 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-[#0066B3]" />
            Imprimir / Guardar PDF
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#003366] hover:bg-[#004488] disabled:opacity-60 rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {saving ? 'Guardando...' : acta.id ? 'Actualizar Acta' : 'Guardar en Nube'}
            </button>
          )}
        </div>
      </div>

      {/* MODO DOCUMENTO EN PANTALLA (Oculto al imprimir o cuando Vista Previa Paginada está activa) */}
      {!previewPaginated && (
        <div className="no-print overflow-x-auto pb-2">
          <div className="bg-white border border-[#003366]/20 shadow-sm rounded-md p-4 sm:p-5 min-w-[1060px] max-w-[1340px] mx-auto text-[#002244]">
            {/* 1. ENCABEZADO SUPERIOR */}
            <div className="grid grid-cols-12 items-start gap-2 pb-2">
              <div className="col-span-3 flex items-center gap-2.5 pt-1">
                <SepconLogo className="h-9 w-auto shrink-0" />
                <PluspetrolLogo className="h-9 w-auto shrink-0" />
              </div>

              <div className="col-span-6 flex flex-col items-center justify-center pt-1.5">
                <h1 className="text-[16px] sm:text-[18px] font-extrabold tracking-tight text-[#003366] text-center uppercase">
                  ACTA DE DEVOLUCIÓN DE MATERIALES
                </h1>
              </div>

              <div className="col-span-3 flex flex-col items-end text-[9px] leading-tight text-[#002244]/85 font-medium">
                <input
                  type="text"
                  readOnly={readOnly}
                  value={acta.codigo_formato}
                  onChange={(e) => updateField('codigo_formato', e.target.value)}
                  aria-label="Código de formato"
                  className="text-right w-full bg-transparent focus:outline-none focus:border-b focus:border-[#0066B3] font-semibold"
                />
                <div className="flex items-center justify-end gap-1 w-full">
                  <span>Fecha:</span>
                  <input
                    type="text"
                    readOnly={readOnly}
                    value={acta.fecha_formato}
                    onChange={(e) => updateField('fecha_formato', e.target.value)}
                    aria-label="Fecha de formato"
                    className="text-right w-16 bg-transparent focus:outline-none focus:border-b focus:border-[#0066B3] tabular-nums"
                  />
                </div>
                <span className="tabular-nums font-semibold">
                  Página 1/{totalPrintPages}
                </span>
              </div>
            </div>

            {/* 2. BLOQUE DE DATOS DE CABECERA */}
            <div className="grid grid-cols-12 gap-x-4 gap-y-1.5 py-2 text-[11px] items-center">
              <div className="col-span-8 flex flex-col gap-1.5">
                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-2 font-bold text-[#003366] uppercase text-[10px]">
                    CLIENTE
                  </label>
                  <div className="col-span-10">
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={acta.cliente}
                      onChange={(e) => updateField('cliente', e.target.value.toUpperCase())}
                      className="w-full font-bold text-[#002244] uppercase bg-transparent border-b border-transparent hover:border-[#0066B3]/35 focus:border-[#003366] focus:outline-none px-1 py-0.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-2 font-bold text-[#003366] uppercase text-[10px]">
                    PROYECTO
                  </label>
                  <div className="col-span-10">
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={acta.proyecto}
                      onChange={(e) => updateField('proyecto', e.target.value.toUpperCase())}
                      placeholder="NOMBRE DEL PROYECTO"
                      className="w-full font-bold text-[#002244] uppercase text-center bg-transparent border-b border-transparent hover:border-[#0066B3]/35 focus:border-[#003366] focus:outline-none px-1 py-0.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-2 font-bold text-[#003366] uppercase text-[10px]">
                    PROVEEDOR
                  </label>
                  <div className="col-span-10">
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={acta.proveedor}
                      onChange={(e) => updateField('proveedor', e.target.value.toUpperCase())}
                      placeholder="PROVEEDOR"
                      className="w-full font-bold text-[#002244] uppercase bg-transparent border-b border-transparent hover:border-[#0066B3]/35 focus:border-[#003366] focus:outline-none px-1 py-0.5"
                    />
                  </div>
                </div>
              </div>

              <div className="col-span-4 flex flex-col gap-1.5 border border-[#0066B3]/25 bg-[#F8FBFE] rounded px-3 py-2">
                <div className="grid grid-cols-12 items-center gap-2">
                  <label className="col-span-6 font-bold text-[#003366] uppercase text-[10px] text-right">
                    FECHA
                  </label>
                  <div className="col-span-6">
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={acta.fecha}
                      onChange={(e) => updateField('fecha', e.target.value)}
                      placeholder="DD/MM/AAAA"
                      className="w-full font-bold text-[#002244] text-center font-mono tabular-nums bg-transparent border-b border-[#0066B3]/30 focus:border-[#003366] focus:outline-none py-0.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-12 items-center gap-2">
                  <div className="col-span-6 flex flex-col items-center text-center leading-tight">
                    <span className="text-[8.5px] font-bold text-[#003366] uppercase">
                      DOCUMENTO DE DEVOLUCION
                    </span>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={acta.documento_devolucion}
                      onChange={(e) => updateField('documento_devolucion', e.target.value)}
                      className="w-16 text-center font-bold text-[#B91C1C] text-[11px] tabular-nums bg-transparent border-b border-transparent focus:border-[#003366] focus:outline-none"
                    />
                  </div>
                  <div className="col-span-6 flex flex-col items-center text-center leading-tight">
                    <span className="text-[8.5px] font-bold text-[#003366] uppercase">
                      REGISTRO DE DEVOLUCIÓN N°
                    </span>
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={acta.numero_registro}
                      onChange={(e) => updateField('numero_registro', e.target.value.toUpperCase())}
                      placeholder="AD0001"
                      className="w-full text-center font-extrabold text-[#B91C1C] text-[13px] tracking-wide uppercase font-mono tabular-nums bg-transparent border-b border-[#0066B3]/35 focus:border-[#003366] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-12 items-center gap-2 pt-0.5">
                  <label className="col-span-6 font-bold text-[#003366] uppercase text-[9.5px] text-right">
                    ALMACEN DESTINO
                  </label>
                  <div className="col-span-6">
                    <input
                      type="text"
                      readOnly={readOnly}
                      value={acta.almacen_destino}
                      onChange={(e) => updateField('almacen_destino', e.target.value.toUpperCase())}
                      placeholder="SEPCON MALVINAS"
                      className="w-full font-bold text-[#002244] text-center uppercase text-[10.5px] bg-transparent border-b border-[#0066B3]/30 focus:border-[#003366] focus:outline-none py-0.5"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 3. BARRA CORPORATIVA DESTACADA */}
            <div className="bg-[#EBF3FA] border-y-2 border-[#0066B3] text-[#002244] px-2.5 py-2 my-1.5 grid grid-cols-12 gap-2 items-center text-[10px]">
              <div className="col-span-4 flex items-center gap-1.5">
                <span className="font-extrabold text-[#003366] shrink-0">CC</span>
                <input
                  type="text"
                  readOnly={readOnly}
                  value={acta.cc}
                  onChange={(e) => updateField('cc', e.target.value)}
                  placeholder="4500.04"
                  className="w-16 font-bold font-mono tabular-nums text-[#002244] bg-white/70 px-1.5 py-0.5 rounded-xs border border-[#0066B3]/25 focus:border-[#003366] focus:outline-none shrink-0"
                />
                <input
                  type="text"
                  readOnly={readOnly}
                  value={acta.cc_descripcion}
                  onChange={(e) => updateField('cc_descripcion', e.target.value.toUpperCase())}
                  placeholder="DESCRIPCIÓN CENTRO DE COSTO"
                  className="flex-1 min-w-0 font-bold text-[#0066B3] text-[9px] uppercase bg-transparent border-b border-transparent focus:border-[#003366] focus:outline-none px-1 py-0.5"
                />
              </div>

              <div className="col-span-2 flex items-center gap-1.5">
                <span className="font-extrabold text-[#003366] shrink-0">AREA</span>
                <input
                  type="text"
                  readOnly={readOnly}
                  value={acta.area}
                  onChange={(e) => updateField('area', e.target.value.toUpperCase())}
                  placeholder="E&I"
                  className="w-full font-bold text-[#002244] uppercase text-center bg-white/70 px-1.5 py-0.5 rounded-xs border border-[#0066B3]/25 focus:border-[#003366] focus:outline-none"
                />
              </div>

              <div className="col-span-3 flex items-center gap-1.5">
                <span className="font-extrabold text-[#003366] leading-tight text-[9px] uppercase shrink-0">
                  ORDEN DE COMPRA /<br />RESERVA
                </span>
                <input
                  type="text"
                  readOnly={readOnly}
                  value={acta.orden_compra}
                  onChange={(e) => updateField('orden_compra', e.target.value.toUpperCase())}
                  placeholder="3100144103"
                  className="w-full font-bold font-mono tabular-nums text-[#002244] text-center bg-white/70 px-1.5 py-0.5 rounded-xs border border-[#0066B3]/25 focus:border-[#003366] focus:outline-none"
                />
              </div>

              <div className="col-span-3 flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly={readOnly}
                  value={acta.documento_referencia}
                  onChange={(e) =>
                    updateField('documento_referencia', e.target.value.toUpperCase())
                  }
                  className="w-28 font-extrabold text-[#003366] text-[9px] uppercase bg-transparent focus:outline-none shrink-0"
                  title="Tipo de documento de referencia"
                />
                <div className="flex items-center gap-1 flex-1 min-w-0">
                  <span className="font-semibold text-[9px] text-[#002244] shrink-0">
                    Guía de Remisión:
                  </span>
                  <input
                    type="text"
                    readOnly={readOnly}
                    value={acta.guia_remision}
                    onChange={(e) => updateField('guia_remision', e.target.value.toUpperCase())}
                    placeholder="T001-00034201"
                    className="w-full font-bold font-mono tabular-nums text-[#002244] bg-white/70 px-1.5 py-0.5 rounded-xs border border-[#0066B3]/25 focus:border-[#003366] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* 4. TABLA DINÁMICA DE MATERIALES */}
            <div className="mt-1 border border-[#003366]/30">
              <table className="w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="bg-[#003366] text-white uppercase font-bold text-[8.5px] tracking-wide">
                    <th className="py-2 px-1 border-r border-white/20 w-9 text-center">ITEM</th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-22 text-center">
                      CODIGO SISTEMA
                    </th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-24 text-center">
                      CODIGO PPC
                    </th>
                    <th className="py-2 px-2 border-r border-white/20 text-center">DESCRIPCION</th>
                    <th className="py-2 px-1 border-r border-white/20 w-13 text-center">UND/MED</th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-20 text-center leading-tight">
                      CANTIDAD DEVUELTA
                    </th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-20 text-center">OC</th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-16 text-center">
                      PROVEEDOR
                    </th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-20 text-center">TAG</th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-14 text-center">COLADA</th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-24 text-center">SERIE</th>
                    <th className="py-2 px-1.5 border-r border-white/20 w-24 text-center">
                      UBICACIÓN
                    </th>
                    <th className="py-2 px-1.5 w-28 text-center">OBSERVACIONES</th>
                    {!readOnly && (
                      <th className="py-2 px-1 w-8 text-center border-l border-white/20">
                        <span className="sr-only">Eliminar</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {acta.items.map((row, idx) => (
                    <tr
                      key={row.id}
                      className={`border-t border-[#003366]/15 ${
                        idx % 2 === 1 ? 'bg-[#F8FBFE]' : 'bg-white'
                      } hover:bg-[#EBF3FA]/50`}
                    >
                      <td className="py-1 px-1 text-center font-bold font-mono tabular-nums border-r border-[#003366]/15 text-[#003366]">
                        {row.item}
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.codigo_sistema}
                          onChange={(e) =>
                            updateItem(row.id, 'codigo_sistema', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-semibold font-mono bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.codigo_ppc}
                          onChange={(e) =>
                            updateItem(row.id, 'codigo_ppc', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-semibold font-mono bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.descripcion}
                          onChange={(e) =>
                            updateItem(row.id, 'descripcion', e.target.value.toUpperCase())
                          }
                          placeholder={readOnly ? '' : 'Descripción del material...'}
                          className="w-full text-left font-semibold bg-transparent px-1.5 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.und_med}
                          onChange={(e) => updateItem(row.id, 'und_med', e.target.value)}
                          className="w-full text-center font-medium bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.cantidad_devuelta}
                          onChange={(e) =>
                            updateItem(row.id, 'cantidad_devuelta', e.target.value)
                          }
                          className="w-full text-center font-bold font-mono tabular-nums bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.oc}
                          onChange={(e) =>
                            updateItem(row.id, 'oc', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-mono tabular-nums font-semibold bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.proveedor}
                          onChange={(e) =>
                            updateItem(row.id, 'proveedor', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-semibold bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.tag}
                          onChange={(e) =>
                            updateItem(row.id, 'tag', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-mono font-semibold bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.colada}
                          onChange={(e) =>
                            updateItem(row.id, 'colada', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-mono font-semibold bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.serie}
                          onChange={(e) =>
                            updateItem(row.id, 'serie', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-mono tabular-nums font-semibold bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5 border-r border-[#003366]/15">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.ubicacion}
                          onChange={(e) =>
                            updateItem(row.id, 'ubicacion', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-semibold bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      <td className="p-0.5">
                        <input
                          type="text"
                          readOnly={readOnly}
                          value={row.observaciones}
                          onChange={(e) =>
                            updateItem(row.id, 'observaciones', e.target.value.toUpperCase())
                          }
                          className="w-full text-center font-bold text-[#B91C1C] bg-transparent px-1 py-1 focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#0066B3]"
                        />
                      </td>
                      {!readOnly && (
                        <td className="p-0.5 text-center border-l border-[#003366]/15">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.id)}
                            disabled={acta.items.length <= 1}
                            className="p-1 text-slate-400 hover:text-red-700 disabled:opacity-30 cursor-pointer"
                            title="Eliminar fila"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Barra inferior de acciones de tabla */}
              <div className="px-3 py-2 bg-[#F8FBFE] border-t border-[#003366]/15 flex flex-wrap items-center justify-between gap-2">
                {!readOnly ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddRows(1)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#003366] bg-[#EBF3FA] hover:bg-[#D8E8F7] border border-[#0066B3]/30 rounded transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Agregar Fila
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAddRows(5)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#003366] bg-white hover:bg-[#EBF3FA] border border-[#0066B3]/30 rounded transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#0066B3]" />
                      Agregar 5 filas
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBulkModal(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0066B3] hover:bg-[#005599] rounded transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      Carga Masiva (Pegar desde Excel / CSV)
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-500">
                    Documento en modo de consulta (Solo Lectura)
                  </span>
                )}

                <span className="text-[11px] text-slate-600 tabular-nums">
                  Total de ítems: <strong className="text-[#003366]">{acta.items.length}</strong> ·
                  Impresión automática: <strong className="text-[#003366]">{totalPrintPages}</strong>{' '}
                  hoja(s) A4 (10 ítems/hoja)
                </span>
              </div>
            </div>

            {/* 5. RECOMENDACIÓN DE ALMACENAMIENTO / COMENTARIOS */}
            <div className="mt-3">
              <label
                htmlFor="acta-comentarios"
                className="block text-[9.5px] font-extrabold text-[#003366] uppercase tracking-wide mb-1"
              >
                RECOMENDACIÓN DE ALMACENAMIENTO / COMENTARIOS :
              </label>
              <textarea
                id="acta-comentarios"
                rows={2}
                readOnly={readOnly}
                value={acta.comentarios}
                onChange={(e) => updateField('comentarios', e.target.value)}
                placeholder={
                  readOnly
                    ? ''
                    : 'Escriba aquí las recomendaciones de almacenamiento, estado de conservación de los materiales devueltos u observaciones generales...'
                }
                className="w-full text-[10px] text-[#002244] bg-[#F8FBFE] border border-[#0066B3]/30 rounded-xs px-2.5 py-1.5 focus:outline-none focus:border-[#003366]"
              />
            </div>

            {/* 6. EVIDENCIA FOTOGRÁFICA EN CUADRÍCULA HORIZONTAL */}
            <div className="mt-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <Camera className="w-4 h-4 text-[#0066B3]" />
                  <span className="text-xs font-bold text-[#003366] uppercase">
                    Registro Fotográfico ({acta.fotos.length})
                  </span>
                </div>

                {!readOnly && (
                  <div className="flex items-center gap-2">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={uploadingPhotos}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0066B3] hover:bg-[#005599] disabled:opacity-60 rounded transition-colors cursor-pointer"
                    >
                      {uploadingPhotos ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      {uploadingPhotos ? 'Subiendo fotos...' : 'Subir Fotografías'}
                    </button>
                  </div>
                )}
              </div>

              {acta.fotos.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {acta.fotos.map((foto) => (
                    <div
                      key={foto.id}
                      className="group relative border-2 border-[#003366]/70 bg-white p-1 aspect-[16/10] flex items-center justify-center overflow-hidden"
                    >
                      <img
                        src={foto.url}
                        alt={foto.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/35 transition-colors flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => setPreviewPhoto(foto)}
                          className="p-1.5 rounded-full bg-white text-[#003366] shadow hover:bg-[#EBF3FA] cursor-pointer"
                          title="Ampliar fotografía"
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemovePhoto(foto)}
                            className="p-1.5 rounded-full bg-white text-red-700 shadow hover:bg-red-50 cursor-pointer"
                            title="Eliminar fotografía"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="border border-dashed border-[#0066B3]/35 bg-[#F8FBFE] rounded py-5 px-4 text-center text-xs text-slate-500">
                  {readOnly
                    ? 'Esta acta no contiene fotografías adjuntas.'
                    : 'No hay fotografías cargadas. Use el botón Subir Fotografías para adjuntar evidencia visual.'}
                </div>
              )}
            </div>

            {/* 7. ARCHIVOS PDF DE RESPALDO */}
            <div className="mt-4 border border-[#0066B3]/25 bg-[#F8FBFE] rounded-md p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#0066B3]" />
                  <span className="text-xs font-bold text-[#003366] uppercase">
                    Documentos PDF de Respaldo ({acta.pdfs.length})
                  </span>
                </div>

                {!readOnly && (
                  <div>
                    <input
                      ref={pdfInputRef}
                      type="file"
                      accept="application/pdf,.pdf"
                      multiple
                      onChange={handlePdfUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => pdfInputRef.current?.click()}
                      disabled={uploadingPdfs}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#003366] bg-white hover:bg-[#EBF3FA] border border-[#0066B3]/35 disabled:opacity-60 rounded transition-colors cursor-pointer"
                    >
                      {uploadingPdfs ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-[#0066B3]" />
                      )}
                      {uploadingPdfs ? 'Subiendo PDF...' : 'Adjuntar PDFs de Respaldo'}
                    </button>
                  </div>
                )}
              </div>

              {acta.pdfs.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {acta.pdfs.map((pdf) => (
                    <div
                      key={pdf.id}
                      className="flex items-center justify-between gap-2 bg-white border border-[#0066B3]/25 rounded px-2.5 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#B91C1C] shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#002244] truncate" title={pdf.name}>
                            {pdf.name}
                          </p>
                          {pdf.size && (
                            <p className="text-[10px] text-slate-500 tabular-nums">
                              {formatBytes(pdf.size)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={pdf.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 text-[#0066B3] hover:bg-[#EBF3FA] rounded"
                          title="Abrir PDF"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <a
                          href={pdf.url}
                          download={pdf.name}
                          className="p-1.5 text-[#003366] hover:bg-[#EBF3FA] rounded"
                          title="Descargar PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemovePdf(pdf)}
                            className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                            title="Quitar PDF"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  {readOnly
                    ? 'Esta acta no tiene archivos PDF de respaldo adjuntos.'
                    : 'Adjunte guías de remisión escaneadas, certificados o actas previas en formato PDF.'}
                </p>
              )}
            </div>

            {/* 8. BLOQUE INFERIOR DE FIRMAS EN 3 COLUMNAS */}
            <div className="mt-5 border border-[#003366]/35">
              <div className="grid grid-cols-1 md:grid-cols-3">
                <SignatureBlock
                  title="ALMACEN SEPCON"
                  readOnly={readOnly}
                  value={acta.firmas.almacen}
                  onChange={(next) =>
                    onChange({
                      ...acta,
                      firmas: { ...acta.firmas, almacen: next },
                    })
                  }
                />
                <SignatureBlock
                  title="QA/QC"
                  readOnly={readOnly}
                  value={acta.firmas.qaqc}
                  onChange={(next) =>
                    onChange({
                      ...acta,
                      firmas: { ...acta.firmas, qaqc: next },
                    })
                  }
                />
                <SignatureBlock
                  title="LOGISTICA PPC"
                  readOnly={readOnly}
                  value={acta.firmas.logistica}
                  onChange={(next) =>
                    onChange({
                      ...acta,
                      firmas: { ...acta.firmas, logistica: next },
                    })
                  }
                />
              </div>
            </div>

            <div className="mt-2 flex items-center justify-end text-[9px] text-[#002244]/75">
              <span className="font-semibold tabular-nums">1/{totalPrintPages}</span>
            </div>
          </div>
        </div>
      )}

      {/* HOJAS PAGINADAS (10 artículos por hoja A4 horizontal; visibles en impresión o en Vista Previa PDF) */}
      <div className={previewPaginated ? 'overflow-x-auto pb-4' : ''}>
        <ActaPrintPages acta={acta} showOnScreen={previewPaginated} />
      </div>

      {/* Modal Carga Masiva Excel / CSV */}
      {!readOnly && showBulkModal && (
        <BulkImportModal
          defaultOc={acta.orden_compra}
          defaultProveedor={acta.proveedor}
          onClose={() => setShowBulkModal(false)}
          onImport={handleBulkImport}
        />
      )}

      {/* Visor ampliado de fotografía */}
      {previewPhoto && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-lg p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              className="absolute -top-3 -right-3 p-1.5 rounded-full bg-[#003366] text-white shadow cursor-pointer"
              aria-label="Cerrar imagen"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={previewPhoto.url}
              alt={previewPhoto.name}
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-auto object-contain rounded"
            />
            <p className="text-center text-xs font-medium text-[#002244] mt-2">
              {previewPhoto.name}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
