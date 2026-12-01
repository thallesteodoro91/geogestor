import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../../services/apiClient';

export interface ClienteGeoFileItem {
  contentKind?: 'vector';
  id: string;
  documentId: string;
  projectId?: string | null;
  fileName: string;
  name?: string;
  type: string;
  format?: string;
  data?: object | null;
  status?: 'ready' | 'needs_crs' | 'needs_review' | 'error';
  sourceCrs?: string | null;
  sourceEpsg?: number | null;
  featureCount?: number;
  vertexCount?: number;
  geometryTypes?: string[];
  bbox?: [number, number, number, number] | null;
  representativePoint?: { latitude: number; longitude: number } | null;
  projectLocation?: { latitude: number; longitude: number } | null;
  locationDifferenceM?: number | null;
  areaM2?: number | null;
  perimeterM?: number | null;
  warnings?: string[];
  topologyIssues?: Array<{ code: string; severity: 'info' | 'warning' | 'blocking'; message: string; featureIndex?: number; repairAvailable?: boolean }>;
  repairs?: string[];
  errorMessage?: string | null;
  processingStage?: string;
  processingProgress?: number;
  sourceDetection?: string | null;
  crsConfidence?: 'high' | 'medium' | 'low' | null;
  axisOrder?: 'longitude-latitude' | 'latitude-longitude';
  representativePointMethod?: string | null;
  simplifiedForDisplay?: boolean;
  precisionCacheBytes?: number;
  displayCacheBytes?: number;
  visible?: boolean;
  color?: string;
  opacity?: number;
}

export function useClienteMapa(clienteId: string | undefined) {
  const query = useQuery<ClienteGeoFileItem[]>({
    queryKey: ['cliente-geo', clienteId],
    queryFn: async () => {
      const res = await apiFetch(`/api/arquivos/cliente/${clienteId}/geo`);
      if (!res.ok) throw new Error('Não foi possível consultar o mapa atual.');
      return (await res.json()).geoFeatures;
    },
    enabled: !!clienteId
  });

  const { geoFiles, reviewLayers, expectedLayerIds, mappedAreaM2 } = useMemo(() => {
    const layers = query.data ?? [];
    const documents = new Map<string, ClienteGeoFileItem[]>();
    for (const layer of layers) {
      const group = documents.get(layer.documentId) ?? [];
      group.push(layer);
      documents.set(layer.documentId, group);
    }
    const groups = [...documents.values()];
    const clientGroups = groups.filter(([layer]) => !layer.projectId);
    const ready = (group: ClienteGeoFileItem[]) => group.every((layer) => layer.status === 'ready');
    const geoFiles = clientGroups.find(ready) ?? groups.find(ready) ?? [];
    const reviewLayers = (clientGroups.find((group) => !ready(group)) ?? []).filter((layer) => layer.status !== 'ready');
    const expectedLayerIds = layers.filter((layer) => !layer.projectId && layer.status === 'ready').map((layer) => layer.id);
    const mappedAreaM2 = geoFiles.reduce((sum, layer) => sum + (layer.areaM2 ?? 0), 0);
    return { geoFiles, reviewLayers, expectedLayerIds, mappedAreaM2 };
  }, [query.data]);

  return { geoFiles, reviewLayers, expectedLayerIds, mappedAreaM2, isLoading: query.isLoading, isError: query.isError };
}
