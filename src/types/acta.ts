export type UserRole = 'admin' | 'editor' | 'lector';

export interface UserProfile {
  id: string;
  nombre: string;
  email: string;
  rol: UserRole;
  created_at?: string;
}

export interface ActaItem {
  id: string;
  item: number;
  codigo_sistema: string;
  codigo_ppc: string;
  descripcion: string;
  und_med: string;
  cantidad_devuelta: string;
  oc: string;
  proveedor: string;
  tag: string;
  colada: string;
  serie: string;
  ubicacion: string;
  observaciones: string;
}

export interface ActaFoto {
  id: string;
  name: string;
  url: string;
  path?: string;
}

export interface ActaPdf {
  id: string;
  name: string;
  url: string;
  path?: string;
  size?: number;
  uploadedAt?: string;
}

export interface SignatureData {
  fecha: string;
  firmaTipo: 'draw' | 'text';
  firmaImagen: string; // Base64 PNG data URL if drawn
  firmaTexto: string; // Typed signature if text mode
  nombre: string;
  cargo: string;
}

export interface ActaFirmas {
  almacen: SignatureData;
  qaqc: SignatureData;
  logistica: SignatureData;
}

export interface ActaDevolucion {
  id?: string;
  codigo_formato: string;
  fecha_formato: string;
  cliente: string;
  proyecto: string;
  proveedor: string;
  fecha: string;
  documento_devolucion: string;
  numero_registro: string;
  almacen_destino: string;
  cc: string;
  cc_descripcion: string;
  area: string;
  orden_compra: string;
  documento_referencia: string;
  guia_remision: string;
  items: ActaItem[];
  comentarios: string;
  fotos: ActaFoto[];
  pdfs: ActaPdf[];
  firmas: ActaFirmas;
  creado_por_id?: string;
  creado_por_email?: string;
  created_at?: string;
  updated_at?: string;
}

export function createEmptyItem(index: number): ActaItem {
  return {
    id: crypto.randomUUID(),
    item: index,
    codigo_sistema: '',
    codigo_ppc: '',
    descripcion: '',
    und_med: 'Und',
    cantidad_devuelta: '1.00',
    oc: '',
    proveedor: '',
    tag: '-',
    colada: '-',
    serie: '-',
    ubicacion: 'ALMACEN SEPCON',
    observaciones: '',
  };
}

export function createEmptySignature(defaultFecha = ''): SignatureData {
  return {
    fecha: defaultFecha,
    firmaTipo: 'draw',
    firmaImagen: '',
    firmaTexto: '',
    nombre: '',
    cargo: '',
  };
}

export function getTodayFormatted(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function createDefaultActa(userEmail?: string): ActaDevolucion {
  const today = getTodayFormatted();
  return {
    codigo_formato: 'PMAI-300-OF-X-002- Prot 01 Revision:0',
    fecha_formato: '15/05/2021',
    cliente: 'PLUSPETROL',
    proyecto: 'TRABAJOS DE INTERCONEXION - ADICIONALES',
    proveedor: 'PPC',
    fecha: today,
    documento_devolucion: '1/1',
    numero_registro: 'AD0001',
    almacen_destino: 'SEPCON MALVINAS',
    cc: '4500.04',
    cc_descripcion: 'TRABAJOS DE INTERCONEXION - ADICIONALES',
    area: 'E&I',
    orden_compra: '3100144103',
    documento_referencia: 'Guía de Remisión',
    guia_remision: '',
    items: [
      createEmptyItem(1),
      createEmptyItem(2),
      createEmptyItem(3),
    ],
    comentarios: '',
    fotos: [],
    pdfs: [],
    firmas: {
      almacen: createEmptySignature(today),
      qaqc: createEmptySignature(today),
      logistica: createEmptySignature(today),
    },
    creado_por_email: userEmail || '',
  };
}
