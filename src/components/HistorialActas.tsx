import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  User,
  X,
} from 'lucide-react';
import { ACTAS_TABLE, isSupabaseConfigured, supabase } from '../lib/supabase';
import type { ActaDevolucion } from '../types/acta';

interface HistorialActasProps {
  onOpenActa: (acta: ActaDevolucion) => void;
  localActas: ActaDevolucion[];
}

export function HistorialActas({ onOpenActa, localActas }: HistorialActasProps) {
  const [actas, setActas] = useState<ActaDevolucion[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filtros solicitados: N° de Registro, Proyecto, Fecha, Creador
  const [filterRegistro, setFilterRegistro] = useState('');
  const [filterProyecto, setFilterProyecto] = useState('');
  const [filterFecha, setFilterFecha] = useState('');
  const [filterCreador, setFilterCreador] = useState('');

  const fetchActas = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setActas(localActas);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const { data, error } = await supabase
        .from(ACTAS_TABLE)
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setActas((data as ActaDevolucion[]) || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar el historial.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [localActas]);

  useEffect(() => {
    fetchActas();
  }, [fetchActas]);

  // Suscripción en tiempo real a actas_devolucion
  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;

    const channel = client
      .channel('actas_devolucion_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: ACTAS_TABLE },
        () => {
          fetchActas();
        }
      )
      .subscribe();

    return () => {
      client.removeChannel(channel);
    };
  }, [fetchActas]);

  const filteredActas = useMemo(() => {
    return actas.filter((item) => {
      const matchReg =
        !filterRegistro.trim() ||
        (item.numero_registro || '').toLowerCase().includes(filterRegistro.trim().toLowerCase());
      const matchProy =
        !filterProyecto.trim() ||
        (item.proyecto || '').toLowerCase().includes(filterProyecto.trim().toLowerCase());
      const matchFecha =
        !filterFecha.trim() ||
        (item.fecha || '').toLowerCase().includes(filterFecha.trim().toLowerCase());
      const matchCreador =
        !filterCreador.trim() ||
        (item.creado_por_email || '').toLowerCase().includes(filterCreador.trim().toLowerCase());
      return matchReg && matchProy && matchFecha && matchCreador;
    });
  }, [actas, filterRegistro, filterProyecto, filterFecha, filterCreador]);

  const hasFilters = Boolean(
    filterRegistro || filterProyecto || filterFecha || filterCreador
  );

  const clearFilters = () => {
    setFilterRegistro('');
    setFilterProyecto('');
    setFilterFecha('');
    setFilterCreador('');
  };

  return (
    <div className="bg-white border border-[#003366]/15 rounded-lg shadow-xs overflow-hidden">
      {/* Encabezado de Historial */}
      <div className="bg-[#003366] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide">
            Historial Global de Actas de Devolución
          </h2>
          <p className="text-xs text-[#EBF3FA]/85 mt-0.5">
            Repositorio compartido en tiempo real con acceso a documentos, evidencias fotográficas y PDFs adjuntos.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchActas}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0066B3] hover:bg-[#0077CC] text-white rounded transition-colors cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {/* Barra de filtros */}
      <div className="bg-[#EBF3FA] border-b border-[#0066B3]/25 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#0066B3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterRegistro}
              onChange={(e) => setFilterRegistro(e.target.value)}
              placeholder="Filtrar por N° de Registro..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#0066B3]/30 rounded focus:outline-none focus:border-[#003366]"
            />
          </div>

          <div className="relative">
            <FolderOpen className="w-3.5 h-3.5 text-[#0066B3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterProyecto}
              onChange={(e) => setFilterProyecto(e.target.value)}
              placeholder="Filtrar por Proyecto..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#0066B3]/30 rounded focus:outline-none focus:border-[#003366]"
            />
          </div>

          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-[#0066B3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterFecha}
              onChange={(e) => setFilterFecha(e.target.value)}
              placeholder="Filtrar por Fecha (ej. 01/12/2026)..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#0066B3]/30 rounded focus:outline-none focus:border-[#003366]"
            />
          </div>

          <div className="relative">
            <User className="w-3.5 h-3.5 text-[#0066B3] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterCreador}
              onChange={(e) => setFilterCreador(e.target.value)}
              placeholder="Filtrar por Creador (correo)..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#0066B3]/30 rounded focus:outline-none focus:border-[#003366]"
            />
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs text-[#002244]">
          <span className="tabular-nums">
            Mostrando <strong>{filteredActas.length}</strong> de <strong>{actas.length}</strong> actas
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-[#003366] font-semibold hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Estado de error */}
      {errorMsg && (
        <div className="m-4 p-3 rounded bg-red-50 border border-red-200 text-xs text-red-800">
          Error al consultar la tabla <code className="font-mono">{ACTAS_TABLE}</code>: {errorMsg}
        </div>
      )}

      {/* Tabla de resultados */}
      {loading && actas.length === 0 ? (
        <div className="p-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#0066B3]" />
          <span>Cargando historial compartido desde Supabase...</span>
        </div>
      ) : filteredActas.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-500">
          <p className="font-semibold text-[#003366] text-sm mb-1">
            No se encontraron actas registradas
          </p>
          <p>
            {hasFilters
              ? 'Pruebe ajustando o limpiando los filtros de búsqueda.'
              : 'Cree y guarde su primera Acta de Devolución para verla en el historial global.'}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F4F7FA] border-b border-[#003366]/20 text-[#003366] uppercase text-[10px] font-bold">
                <th className="py-2.5 px-4">N° Registro</th>
                <th className="py-2.5 px-3">Fecha</th>
                <th className="py-2.5 px-3">Proyecto / Cliente</th>
                <th className="py-2.5 px-3">Almacén Destino / OC</th>
                <th className="py-2.5 px-3 text-center">Ítems</th>
                <th className="py-2.5 px-3 text-center">Fotos</th>
                <th className="py-2.5 px-3">PDFs Adjuntos</th>
                <th className="py-2.5 px-3">Creado Por</th>
                <th className="py-2.5 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredActas.map((row) => (
                <tr key={row.id || row.numero_registro} className="hover:bg-[#EBF3FA]/45 transition-colors">
                  <td className="py-3 px-4 font-mono font-bold text-[#B91C1C] tabular-nums whitespace-nowrap">
                    {row.numero_registro || 'S/N'}
                  </td>
                  <td className="py-3 px-3 font-mono tabular-nums text-[#002244] whitespace-nowrap">
                    {row.fecha || '-'}
                  </td>
                  <td className="py-3 px-3 max-w-xs">
                    <p className="font-bold text-[#003366] truncate" title={row.proyecto}>
                      {row.proyecto || 'SIN PROYECTO'}
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">
                      {row.cliente} {row.area ? `· ${row.area}` : ''} {row.cc ? `· CC ${row.cc}` : ''}
                    </p>
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#002244]">{row.almacen_destino || '-'}</p>
                    <p className="text-[11px] text-slate-600 font-mono tabular-nums">
                      OC: {row.orden_compra || '-'}
                    </p>
                  </td>
                  <td className="py-3 px-3 text-center font-mono tabular-nums font-bold text-[#003366]">
                    {row.items?.length || 0}
                  </td>
                  <td className="py-3 px-3 text-center">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#002244]">
                      <ImageIcon className="w-3.5 h-3.5 text-[#0066B3]" />
                      {row.fotos?.length || 0}
                    </span>
                  </td>
                  <td className="py-3 px-3 max-w-[210px]">
                    {row.pdfs && row.pdfs.length > 0 ? (
                      <div className="flex flex-col gap-1">
                        {row.pdfs.map((pdf) => (
                          <div key={pdf.id} className="flex items-center gap-1.5 text-[11px]">
                            <FileText className="w-3.5 h-3.5 text-[#B91C1C] shrink-0" />
                            <a
                              href={pdf.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#0066B3] hover:underline truncate font-medium"
                              title={`Abrir ${pdf.name}`}
                            >
                              {pdf.name}
                            </a>
                            <a
                              href={pdf.url}
                              download={pdf.name}
                              className="text-slate-500 hover:text-[#003366] shrink-0"
                              title="Descargar PDF"
                            >
                              <Download className="w-3 h-3" />
                            </a>
                            <a
                              href={pdf.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-slate-500 hover:text-[#003366] shrink-0"
                              title="Ver en nueva pestaña"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-400 text-[11px]">Sin adjuntos</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-[11px] text-slate-700">
                    {row.creado_por_email || 'Usuario local'}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenActa(row)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#003366] hover:bg-[#004488] rounded transition-colors cursor-pointer"
                    >
                      Abrir Acta
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
