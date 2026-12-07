import axios from 'axios';
import { earlyOr } from '../../utils/earlyData';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const PATH = '/api/visit-places/all?limit=100';

/** The Visit Taxila place list, shared by the page and the navbar prefetch. */
export const walkQuery = {
  queryKey: ['visitPlaces', 'walk'],
  queryFn: async () => {
    const res = await earlyOr(PATH, async () => (await axios.get(`${API_BASE_URL}${PATH}`)).data);
    return Array.isArray(res) ? res : res.visitPlaces || [];
  },
  staleTime: 10 * 60 * 1000
};

/**
 * Get Visit Taxila ready before it is opened (on hover, focus or touch of
 * its link): the page's code, the place list and the first photo.
 */
export const prefetchVisitTaxila = (queryClient) => {
  import('./PilgrimsWalk').catch(() => {});
  queryClient.prefetchQuery(walkQuery).catch(() => {});
};
