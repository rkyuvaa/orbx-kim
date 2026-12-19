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
} = kitInstallationApi;
