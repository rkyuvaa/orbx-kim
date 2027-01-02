import { baseApi } from './baseApi';
import type {
  SalesQuotation,
  SalesQuotationInput,
  SalesQuoteStatus,
  SalesTemplate,
  SalesTemplateInput,
} from '@/types/sales';

export const salesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listSalesTemplates: build.query<SalesTemplate[], { active_only?: boolean } | void>({
      query: (arg) => ({
        url: '/sales/templates',
        params: arg && 'active_only' in arg ? { active_only: arg.active_only } : undefined,
      }),
      providesTags: ['SalesConfig'],
    }),
    createSalesTemplate: build.mutation<SalesTemplate, SalesTemplateInput>({
      query: (body) => ({ url: '/sales/templates', method: 'POST', body }),
      invalidatesTags: ['SalesConfig'],
    }),
    updateSalesTemplate: build.mutation<SalesTemplate, { id: number; body: Partial<SalesTemplateInput> }>({
      query: ({ id, body }) => ({ url: `/sales/templates/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['SalesConfig'],
    }),
    deleteSalesTemplate: build.mutation<void, number>({
      query: (id) => ({ url: `/sales/templates/${id}`, method: 'DELETE' }),
      invalidatesTags: ['SalesConfig'],
    }),

    listSalesQuotations: build.query<SalesQuotation[], { q?: string; status?: string } | void>({
      query: (arg) => ({
        url: '/sales/quotations',
        params: arg || undefined,
      }),
      providesTags: ['SalesQuotations'],
    }),
    createSalesQuotation: build.mutation<SalesQuotation, SalesQuotationInput>({
      query: (body) => ({ url: '/sales/quotations', method: 'POST', body }),
      invalidatesTags: ['SalesQuotations', 'CustomerMasters'],
    }),
    updateSalesQuotation: build.mutation<SalesQuotation, { id: number; body: Partial<SalesQuotationInput> }>({
      query: ({ id, body }) => ({ url: `/sales/quotations/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['SalesQuotations', 'CustomerMasters'],
    }),
    updateSalesQuotationStatus: build.mutation<SalesQuotation, { id: number; status: SalesQuoteStatus }>({
      query: ({ id, status }) => ({ url: `/sales/quotations/${id}/status`, method: 'POST', body: { status } }),
      invalidatesTags: ['SalesQuotations', 'CustomerMasters', 'InvStock' as any, 'InvTransactions' as any],
    }),
    ensureSalesDocumentNumber: build.mutation<SalesQuotation, number>({
      query: (id) => ({ url: `/sales/quotations/${id}/ensure-number`, method: 'POST' }),
      invalidatesTags: ['SalesQuotations'],
    }),
    deleteSalesQuotation: build.mutation<void, number>({
      query: (id) => ({ url: `/sales/quotations/${id}`, method: 'DELETE' }),
      invalidatesTags: ['SalesQuotations'],
    }),
  }),
});

export const {
  useListSalesTemplatesQuery,
  useCreateSalesTemplateMutation,
  useUpdateSalesTemplateMutation,
  useDeleteSalesTemplateMutation,
  useListSalesQuotationsQuery,
  useCreateSalesQuotationMutation,
  useUpdateSalesQuotationMutation,
  useUpdateSalesQuotationStatusMutation,
  useEnsureSalesDocumentNumberMutation,
  useDeleteSalesQuotationMutation,
} = salesApi;
