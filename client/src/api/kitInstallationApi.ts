import { baseApi } from './baseApi';

export interface KitProduct {
  id: number;
  part_number: string;
  name: string;
  serial_number?: string | null;
  uom: string;
  is_serial_mandatory: boolean;
  description?: string | null;
  inv_item_id?: number | null;
  inv_item_sku?: string | null;
  inv_item_name?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface KitProductCreatePayload {
  part_number: string;
  name: string;
  serial_number?: string | null;
  uom: string;
  is_serial_mandatory: boolean;
  description?: string | null;
  inv_item_id?: number | null;
  is_active?: boolean;
}

export interface KitBomLine {
  id?: number;
  bom_id?: number;
  product_id?: number | null;
  part_number: string;
  product_name: string;
  serial_number?: string | null;
  quantity: number;
  uom: string;
  is_serial_mandatory: boolean;
  sort_order: number;
}

export interface KitBomTemplate {
  id: number;
  bom_code: string;
  name: string;
  description?: string | null;
  uom: string;
  version: string;
  is_active: boolean;
  inv_item_id?: number | null;
  inv_item_sku?: string | null;
  inv_item_name?: string | null;
  lines: KitBomLine[];
  line_count: number;
  mandatory_serial_count: number;
  created_at: string;
  updated_at: string;
}

export interface KitBomTemplateCreatePayload {
  bom_code: string;
  name: string;
  description?: string | null;
  uom: string;
  version: string;
  is_active: boolean;
  inv_item_id?: number | null;
  lines: Omit<KitBomLine, 'id' | 'bom_id'>[];
}

export interface KitImportResult {
  created_count: number;
  updated_count: number;
  skipped_count: number;
  boms_created: number;
  boms_updated: number;
  lines_imported: number;
  errors: string[];
}

export interface KitBomImportPayload {
  bom_code?: string;
  bom_name?: string;
  bom_uom?: string;
  bom_version?: string;
  description?: string;
  inv_item_id?: number | null;
  auto_create_products?: boolean;
  replace_existing_lines?: boolean;
  rows: Record<string, string>[];
}

export type KitInstallationStatus = string;

export interface KitInstallationStage {
  id: number;
  key: string;
  label: string;
  color?: string | null;
  order_index: number;
  enabled: boolean;
  is_completed: boolean;
  count: number;
  created_at: string;
  updated_at: string;
}

export interface KitInstallationStagePayload {
  key: string;
  label: string;
  color?: string | null;
  order_index: number;
  enabled: boolean;
  is_completed: boolean;
}

export interface KitSalesOrderItemSerials {
  item_id?: number | null;
  product_name: string;
  bom_id?: number | null;
  serial_numbers: string[];
}

export interface KitSalesOrderVehicle {
  sales_order_id: number;
  order_no?: string | null;
  invoice_no?: string | null;
  vehicle_number: string;
  customer_name: string;
  contact_number?: string | null;
  product_name?: string | null;
  bom_id?: number | null;
  kit_number?: string | null;
  vehicle_year?: string | null;
  chassis_number?: string | null;
  items?: KitSalesOrderItemSerials[];
}

export interface KitSerialComponentSlot {
  bom_id?: number | null;
  bom_line_id?: number | null;
  bom_code?: string | null;
  bom_name?: string | null;
  bom_version?: string | null;
  part_number: string;
  product_name: string;
  uom: string;
  unit_index: number;
  is_serial_mandatory: boolean;
  has_linked_serial: boolean;
  serial_no?: string | null;
}

export interface KitSerialComponentsResponse {
  kit_number: string;
  found_in_inventory: boolean;
  has_linked_components: boolean;
  bom_id?: number | null;
  bom_code?: string | null;
  bom_name?: string | null;
  bom_version?: string | null;
  slots: KitSerialComponentSlot[];
}

export interface KitVerifyComponentPayload {
  part_number: string;
  serial_number: string;
  already_scanned: string[];
}

export interface KitVerifyComponentResponse {
  matched: boolean;
  message: string;
}

export interface KitVehicleModel {
  id: number;
  name: string;
  make?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface KitVehicleModelPayload {
  name: string;
  make?: string | null;
  is_active: boolean;
}

export interface KitInstallationComponent {
  id?: number;
  installation_id?: number;
  bom_line_id?: number | null;
  part_number: string;
  product_name: string;
  serial_number?: string | null;
  quantity: number;
  uom: string;
  is_serial_mandatory: boolean;
  sort_order: number;
}

export interface KitInstallationRecord {
  id: number;
  installation_number: string;
  status: KitInstallationStatus;
  bom_id?: number | null;
  bom_code?: string | null;
  bom_name?: string | null;
  sales_order_id?: number | null;

  vehicle_number?: string | null;
  invoice_number?: string | null;
  customer_name: string;
  contact_number?: string | null;
  product_name?: string | null;
  vehicle_model?: string | null;
  vehicle_year?: string | null;
  installation_scheduled?: string | null;

  chassis_number?: string | null;
  engine_number?: string | null;
  kit_number?: string | null;
  retro_fitment_centre?: string | null;
  installation_completed_on?: string | null;
  odometer_reading?: string | null;
  prir_form_url?: string | null;
  prir_form_name?: string | null;
  final_qc_url?: string | null;
  final_qc_name?: string | null;

  notes?: string | null;
  components: KitInstallationComponent[];
  created_at: string;
  updated_at: string;
}

export interface KitInstallationPayload {
  status: KitInstallationStatus;
  bom_id?: number | null;
  sales_order_id?: number | null;
  vehicle_number?: string | null;
  invoice_number?: string | null;
  customer_name: string;
  contact_number?: string | null;
  product_name?: string | null;
  vehicle_model?: string | null;
  vehicle_year?: string | null;
  installation_scheduled?: string | null;
  chassis_number?: string | null;
  engine_number?: string | null;
  kit_number?: string | null;
  retro_fitment_centre?: string | null;
  installation_completed_on?: string | null;
  odometer_reading?: string | null;
  prir_form_url?: string | null;
  prir_form_name?: string | null;
  final_qc_url?: string | null;
  final_qc_name?: string | null;
  notes?: string | null;
  components: Omit<KitInstallationComponent, 'id' | 'installation_id'>[];
}

export const kitInstallationApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listKitProducts: build.query<
      KitProduct[],
      { search?: string; is_active?: boolean; is_serial_mandatory?: boolean } | void
    >({
      query: (params) => ({
        url: '/kit-installation/products',
        params: params || undefined,
      }),
      providesTags: ['KitProducts'],
    }),
    createKitProduct: build.mutation<KitProduct, KitProductCreatePayload>({
      query: (body) => ({
        url: '/kit-installation/products',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitProducts'],
    }),
    updateKitProduct: build.mutation<
      KitProduct,
      { id: number; body: Partial<KitProductCreatePayload> }
    >({
      query: ({ id, body }) => ({
        url: `/kit-installation/products/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['KitProducts', 'KitBoms'],
    }),
    deleteKitProduct: build.mutation<void, number>({
      query: (id) => ({
        url: `/kit-installation/products/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['KitProducts'],
    }),
    importKitProducts: build.mutation<
      KitImportResult,
      { rows: Record<string, string>[]; duplicate_mode?: 'SKIP' | 'UPDATE' }
    >({
      query: (body) => ({
        url: '/kit-installation/products/import',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitProducts'],
    }),

    listKitBoms: build.query<
      KitBomTemplate[],
      { search?: string; is_active?: boolean } | void
    >({
      query: (params) => ({
        url: '/kit-installation/boms',
        params: params || undefined,
      }),
      providesTags: ['KitBoms'],
    }),
    getKitBom: build.query<KitBomTemplate, number>({
      query: (id) => `/kit-installation/boms/${id}`,
      providesTags: ['KitBoms'],
    }),
    createKitBom: build.mutation<KitBomTemplate, KitBomTemplateCreatePayload>({
      query: (body) => ({
        url: '/kit-installation/boms',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitBoms'],
    }),
    updateKitBom: build.mutation<
      KitBomTemplate,
      { id: number; body: Partial<KitBomTemplateCreatePayload> }
    >({
      query: ({ id, body }) => ({
        url: `/kit-installation/boms/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['KitBoms'],
    }),
    deleteKitBom: build.mutation<void, number>({
      query: (id) => ({
        url: `/kit-installation/boms/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['KitBoms'],
    }),
    importKitBoms: build.mutation<KitImportResult, KitBomImportPayload>({
      query: (body) => ({
        url: '/kit-installation/boms/import',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitBoms', 'KitProducts'],
    }),

    listInstallations: build.query<
      KitInstallationRecord[],
      { search?: string; status?: string; completed_only?: boolean } | void
    >({
      query: (params) => ({
        url: '/kit-installation/installations',
        params: params || undefined,
      }),
      providesTags: ['KitInstallations'],
    }),
    getKitSerialComponents: build.query<
      KitSerialComponentsResponse,
      { kitNumber: string; bomId?: number | null }
    >({
      query: ({ kitNumber, bomId }) => ({
        url: `/kit-installation/kit-serial/${encodeURIComponent(kitNumber)}/components`,
        params: bomId ? { bom_id: bomId } : undefined,
      }),
    }),
    verifyKitComponentSerial: build.mutation<
      KitVerifyComponentResponse,
      { kitNumber: string; bomId?: number | null; body: KitVerifyComponentPayload }
    >({
      query: ({ kitNumber, bomId, body }) => ({
        url: `/kit-installation/kit-serial/${encodeURIComponent(kitNumber)}/verify-component`,
        method: 'POST',
        params: bomId ? { bom_id: bomId } : undefined,
        body,
      }),
    }),
    createInstallation: build.mutation<KitInstallationRecord, KitInstallationPayload>({
      query: (body) => ({
        url: '/kit-installation/installations',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitInstallations', 'KitInstallationStages'],
    }),
    updateInstallation: build.mutation<
      KitInstallationRecord,
      { id: number; body: Partial<KitInstallationPayload> }
    >({
      query: ({ id, body }) => ({
        url: `/kit-installation/installations/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['KitInstallations', 'KitInstallationStages'],
    }),
    deleteInstallation: build.mutation<void, number>({
      query: (id) => ({
        url: `/kit-installation/installations/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['KitInstallations', 'KitInstallationStages'],
    }),
    uploadInstallationFile: build.mutation<
      { url: string; filename: string },
      { docType: 'prir_form' | 'final_qc' | 'general'; file: File }
    >({
      query: ({ docType, file }) => {
        const formData = new FormData();
        formData.append('file', file);
        return {
          url: `/kit-installation/installations/upload?doc_type=${docType}`,
          method: 'POST',
          body: formData,
        };
      },
    }),

    listInstallationStages: build.query<
      KitInstallationStage[],
      { enabled_only?: boolean } | void
    >({
      query: (params) => ({
        url: '/kit-installation/stages',
        params: params || undefined,
      }),
      providesTags: ['KitInstallationStages'],
    }),
    createInstallationStage: build.mutation<
      KitInstallationStage,
      KitInstallationStagePayload
    >({
      query: (body) => ({
        url: '/kit-installation/stages',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitInstallationStages'],
    }),
    updateInstallationStage: build.mutation<
      KitInstallationStage,
      { id: number; body: Partial<KitInstallationStagePayload> }
    >({
      query: ({ id, body }) => ({
        url: `/kit-installation/stages/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['KitInstallationStages'],
    }),
    deleteInstallationStage: build.mutation<void, number>({
      query: (id) => ({
        url: `/kit-installation/stages/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['KitInstallationStages'],
    }),

    listSalesOrderVehicles: build.query<
      KitSalesOrderVehicle[],
      { search?: string } | void
    >({
      query: (params) => ({
        url: '/kit-installation/sales-orders/vehicles',
        params: params || undefined,
      }),
    }),

    listKitVehicleModels: build.query<
      KitVehicleModel[],
      { is_active?: boolean } | void
    >({
      query: (params) => ({
        url: '/kit-installation/vehicle-models',
        params: params || undefined,
      }),
      providesTags: ['KitVehicleModels'],
    }),
    createKitVehicleModel: build.mutation<KitVehicleModel, KitVehicleModelPayload>({
      query: (body) => ({
        url: '/kit-installation/vehicle-models',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['KitVehicleModels'],
    }),
    updateKitVehicleModel: build.mutation<
      KitVehicleModel,
      { id: number; body: Partial<KitVehicleModelPayload> }
    >({
      query: ({ id, body }) => ({
        url: `/kit-installation/vehicle-models/${id}`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: ['KitVehicleModels'],
    }),
    deleteKitVehicleModel: build.mutation<void, number>({
      query: (id) => ({
        url: `/kit-installation/vehicle-models/${id}`,
        method: 'DELETE',
      }),
      invalidatesTags: ['KitVehicleModels'],
    }),
  }),
});

export const {
  useListKitProductsQuery,
  useCreateKitProductMutation,
  useUpdateKitProductMutation,
  useDeleteKitProductMutation,
  useImportKitProductsMutation,
  useListKitBomsQuery,
  useGetKitBomQuery,
  useCreateKitBomMutation,
  useUpdateKitBomMutation,
  useDeleteKitBomMutation,
  useImportKitBomsMutation,
  useListInstallationsQuery,
  useGetKitSerialComponentsQuery,
  useLazyGetKitSerialComponentsQuery,
  useVerifyKitComponentSerialMutation,
  useCreateInstallationMutation,
  useUpdateInstallationMutation,
  useDeleteInstallationMutation,
  useUploadInstallationFileMutation,
  useListInstallationStagesQuery,
  useCreateInstallationStageMutation,
  useUpdateInstallationStageMutation,
  useDeleteInstallationStageMutation,
  useListSalesOrderVehiclesQuery,
  useListKitVehicleModelsQuery,
  useCreateKitVehicleModelMutation,
  useUpdateKitVehicleModelMutation,
  useDeleteKitVehicleModelMutation,
} = kitInstallationApi;
