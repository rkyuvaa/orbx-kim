import { baseApi } from './baseApi';
import type {
  CustomerMaster,
  CustomerMasterDetail,
  CustomerMasterInput,
} from '@/types/customerMaster';

export const customerMasterApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    listCustomerMasters: build.query<CustomerMaster[], { q?: string } | void>({
      query: (arg) => ({
        url: '/customer-masters',
        params: arg || undefined,
      }),
      providesTags: ['CustomerMasters'],
    }),
    getCustomerMaster: build.query<CustomerMasterDetail, number>({
      query: (id) => `/customer-masters/${id}`,
      providesTags: (_res, _err, id) => [{ type: 'CustomerMasters', id }],
    }),
    createCustomerMaster: build.mutation<CustomerMaster, CustomerMasterInput>({
      query: (body) => ({ url: '/customer-masters', method: 'POST', body }),
      invalidatesTags: ['CustomerMasters'],
    }),
    updateCustomerMaster: build.mutation<CustomerMaster, { id: number; body: Partial<CustomerMasterInput> }>({
      query: ({ id, body }) => ({ url: `/customer-masters/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['CustomerMasters'],
    }),
    deleteCustomerMaster: build.mutation<void, number>({
      query: (id) => ({ url: `/customer-masters/${id}`, method: 'DELETE' }),
      invalidatesTags: ['CustomerMasters'],
    }),
    syncCustomersFromSales: build.mutation<{ synced: number }, void>({
      query: () => ({ url: '/customer-masters/sync-from-sales', method: 'POST' }),
      invalidatesTags: ['CustomerMasters'],
    }),
  }),
});

export const {
  useListCustomerMastersQuery,
  useGetCustomerMasterQuery,
  useCreateCustomerMasterMutation,
  useUpdateCustomerMasterMutation,
  useDeleteCustomerMasterMutation,
  useSyncCustomersFromSalesMutation,
} = customerMasterApi;
