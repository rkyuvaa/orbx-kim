export type SalesQuoteStatus = 'DRAFT' | 'SENT' | 'CONFIRMED' | 'INVOICED' | 'CANCELLED';

export interface SalesTemplateLine {
  id?: number;
  item_id?: number | null;
  product_name: string;
  qty: number;
  unit_id?: number | null;
  unit_name?: string | null;
  unit_price: number;
  tax_rate_id?: number | null;
  tax_pct: number;
}

export interface SalesTemplate {
  id: number;
  name: string;
  description?: string | null;
  is_active: boolean;
  lines: SalesTemplateLine[];
  created_at: string;
  updated_at: string;
}

export interface SalesTemplateInput {
  name: string;
  description?: string | null;
  is_active?: boolean;
  lines: SalesTemplateLine[];
}

export interface SalesQuotationLine {
  id?: number;
  item_id?: number | null;
  product_name: string;
  qty: number;
  unit_id?: number | null;
  unit_name?: string | null;
  unit_price: number;
  tax_rate_id?: number | null;
  tax_pct: number;
  tax_amount?: number;
  line_total?: number;
  serial_numbers?: string | null;
}

export interface SalesQuotation {
  id: number;
  quote_no: string;
  order_no?: string | null;
  invoice_no?: string | null;
  status: SalesQuoteStatus;

  customer_name: string;
  customer_address?: string | null;
  city?: string | null;
  pin_code?: string | null;
  customer_phone?: string | null;

  template_id?: number | null;
  template_name?: string | null;
  quote_date: string;
  expiry_date: string;
  finance_company_id?: number | null;
  finance_company_name?: string | null;

  vehicle_number?: string | null;
  chassis_number?: string | null;
  vehicle_year?: string | null;
  do_number?: string | null;
  down_payment: number;
  balance_by_finance: number;

  subtotal: number;
  tax_total: number;
  grand_total: number;
  notes?: string | null;
  stock_deducted: boolean;

  lines: SalesQuotationLine[];
  created_at: string;
  updated_at: string;
}

export interface SalesQuotationInput {
  customer_name: string;
  customer_address?: string | null;
  city?: string | null;
  pin_code?: string | null;
  customer_phone?: string | null;

  template_id?: number | null;
  quote_date?: string;
  expiry_date?: string;
  finance_company_id?: number | null;

  vehicle_number?: string | null;
  chassis_number?: string | null;
  vehicle_year?: string | null;
  do_number?: string | null;
  down_payment: number;
  balance_by_finance?: number;

  notes?: string | null;
  lines: SalesQuotationLine[];
}
