export interface CustomerVehicle {
  id: number;
  vehicle_number?: string | null;
  chassis_number?: string | null;
  vehicle_year?: string | null;
  created_at: string;
}

export interface CustomerSaleSummary {
  id: number;
  quote_no: string;
  order_no?: string | null;
  invoice_no?: string | null;
  status: string;
  quote_date: string;
  vehicle_number?: string | null;
  chassis_number?: string | null;
  grand_total: number;
}

export interface CustomerInstallationSummary {
  id: number;
  installation_number: string;
  status: string;
  product_name?: string | null;
  vehicle_number?: string | null;
  chassis_number?: string | null;
  invoice_number?: string | null;
  installation_scheduled?: string | null;
  installation_completed_on?: string | null;
}

export interface CustomerServiceHistorySummary {
  id: number;
  complaint_no: string;
  status: string;
  vehicle_number?: string | null;
  chassis_number?: string | null;
  description?: string | null;
  created_at: string;
}

export interface CustomerMaster {
  id: number;
  customer_code: string;
  customer_name: string;
  phone_number?: string | null;
  address?: string | null;
  city?: string | null;
  pin_code?: string | null;
  vehicle_number?: string | null;
  chassis_number?: string | null;
  vehicle_year?: string | null;
  latest_invoice_no?: string | null;
  is_active: boolean;
  vehicles: CustomerVehicle[];
  invoice_numbers: string[];
  installation_numbers: string[];
  service_count: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerMasterDetail extends CustomerMaster {
  invoices: CustomerSaleSummary[];
  installations: CustomerInstallationSummary[];
  service_history: CustomerServiceHistorySummary[];
}

export interface CustomerMasterInput {
  customer_name: string;
  phone_number?: string | null;
  address?: string | null;
  city?: string | null;
  pin_code?: string | null;
  vehicle_number?: string | null;
  chassis_number?: string | null;
  vehicle_year?: string | null;
}
