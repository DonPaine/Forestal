export type FactorType = { 
  factor: number | null; 
  label: string; 
  confirmado: boolean; 
  notas?: string; 
};

export interface RegistroType {
  id?: string;
  uuid?: string;
  numero_guia: string;
  fecha: string;
  faenaId?: string;
  predio?: string;
  especieMedida: string;
  clasificacion: string;
  modo_medicion: 'mr' | 'm3_directo';
  metros_cubicos: number;
  metros_ruma?: number;
  factor_usado?: number;
  empresa_transporte: string;
  conductor: string;
  precio_m3: number;
  valor_total: number;
  registrado_por?: string;
  creado_en?: any;
  observaciones?: string;
}
