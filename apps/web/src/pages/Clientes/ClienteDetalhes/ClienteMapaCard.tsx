import { SearchField } from '../../../components/SearchField';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import markerIconUrl from 'leaflet/dist/images/marker-icon.png';
import markerIconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png';
import {
  Crosshair,
  Eye,
  MapTrifold,
  Spinner,
  UploadSimple
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { MapBaseNotice } from '../../../components/maps/MapBaseNotice';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { FormSelect } from '../../../components/Form';
import { createBaseTileLayer, createNeutralGridLayer } from '../../../utils/mapTiles';
import { apiFetch } from '../../../services/apiClient';
import { useClienteMapa, type ClienteGeoFileItem } from './useClienteMapa';
import { primarySmallActionButtonClass, secondarySmallActionButtonClass } from '../../../utils/actionStyles';
import { cn } from '../../../utils/cn';
import {
  MBTILES_SURVEY_GUIDANCE,
  RASTER_SURVEY_GUIDANCE,
  SHAPEFILE_COMPONENT_EXTENSIONS,
  VECTOR_SURVEY_ACCEPT,
  VECTOR_SURVEY_GUIDANCE,
  classifyVectorSurveyFileName,
  fileExtension
} from '../../../utils/geospatialFilePolicy';

delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIconRetinaUrl,
  iconUrl: markerIconUrl,
  shadowUrl: markerShadowUrl,
});

type AreaUnit = 'ha' | 'm2';

function formatAreaValue(areaM2: number, unit: AreaUnit) {
  const value = unit === 'ha' ? areaM2 / 10000 : areaM2;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: unit === 'ha' ? 2 : 0,
    maximumFractionDigits: unit === 'ha' ? 2 : 0
  }).format(value);
}

interface CrsCatalogItem {
  code: string;
  name: string;
  datum: string;
  kind: string;
  zone?: number;
}

interface CrsPreviewResult {
  documentId: string;
  fileName: string;
  layers: Array<{
    name: string;
    sourceCrs: string;
    axisOrder: string;
    targetCrs: string;
    bbox: [number, number, number, number];
    representativePoint: { latitude: number; longitude: number };
    featureCount: number;
    vertexCount: number;
    overlapsBrazil: boolean;
    warnings: string[];
    axisComparison?: Array<{
      axisOrder: string;
      bbox: [number, number, number, number];
      representativePoint: { latitude: number; longitude: number };
      overlapsBrazil: boolean;
      warnings: string[];
    }>;
  }>;
}

export function ClienteMapaCard({ clienteId, clienteNome, className = '' }: { clienteId: string; clienteNome: string; className?: string }) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const geojsonLayerGroupRef = useRef<L.LayerGroup | null>(null);
  const geojsonLayersRef = useRef(new Map<string, L.GeoJSON>());
  const baseTileLayerRef = useRef<L.TileLayer | null>(null);
  const neutralGridLayerRef = useRef<L.GridLayer | null>(null);
  const queryClient = useQueryClient();

  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [baseMapUnavailable, setBaseMapUnavailable] = useState(() => !navigator.onLine);
  const [hasFittableGeometry, setHasFittableGeometry] = useState(false);
  const [displayDataByLayer, setDisplayDataByLayer] = useState<Record<string, object | null>>({});
  const [crsSelections, setCrsSelections] = useState<Record<string, string>>({});
  const [crsSearches, setCrsSearches] = useState<Record<string, string>>({});
  const [crsPreviews, setCrsPreviews] = useState<Record<string, CrsPreviewResult | null>>({});
  const [favoriteCrs, setFavoriteCrs] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('geogestor:crs-favorites') || '[]'); } catch { return []; }
  });
  const [recentCrs, setRecentCrs] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('geogestor:crs-recents') || '[]'); } catch { return []; }
  });
  const [processingDocumentId, setProcessingDocumentId] = useState<string | null>(null);
  const [processingProgress, setProcessingProgress] = useState<{ stage: string; progress: number; cancelRequested?: boolean } | null>(null);
  const [axisSelections, setAxisSelections] = useState<Record<string, 'longitude-latitude' | 'latitude-longitude'>>({});
  const [pendingUpload, setPendingUpload] = useState<{ file: File; expectedLayerIds: string[] } | null>(null);
  const uploadInProgress = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: crsCatalog = [] } = useQuery<CrsCatalogItem[]>({
    queryKey: ['geospatial-crs-catalog'],
    queryFn: async () => {
      const response = await apiFetch('/api/arquivos/geospatial/crs-catalog');
      if (!response.ok) return [];
      return (await response.json()).items || [];
    },
    staleTime: Infinity
  });

  const crsPreviewMutation = useMutation({
    mutationFn: async (layer: ClienteGeoFileItem) => {
      const response = await apiFetch(`/api/arquivos/geospatial/${layer.documentId}/preview-crs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCrs: crsSelections[layer.documentId] || layer.sourceCrs || 'EPSG:4326',
          axisOrder: axisSelections[layer.documentId] || 'longitude-latitude'
        })
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Não foi possível gerar a prévia do SRC.');
      return body as CrsPreviewResult;
    },
    onSuccess: (preview) => {
      setCrsPreviews((current) => ({ ...current, [preview.documentId]: preview }));
      const code = preview.layers[0]?.sourceCrs;
      if (code) setRecentCrs((current) => [code, ...current.filter((item) => item !== code)].slice(0, 6));
    },
    onError: (error: Error) => toast.error(error.message)
  });

  useEffect(() => { localStorage.setItem('geogestor:crs-favorites', JSON.stringify(favoriteCrs)); }, [favoriteCrs]);
  useEffect(() => { localStorage.setItem('geogestor:crs-recents', JSON.stringify(recentCrs)); }, [recentCrs]);

  const reloadBaseMap = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (baseTileLayerRef.current) map.removeLayer(baseTileLayerRef.current);
    if (neutralGridLayerRef.current) map.removeLayer(neutralGridLayerRef.current);
    baseTileLayerRef.current = null;
    neutralGridLayerRef.current = null;
    setBaseMapUnavailable(!navigator.onLine);
    baseTileLayerRef.current = createBaseTileLayer(map, () => {
      setBaseMapUnavailable(true);
      if (!neutralGridLayerRef.current) neutralGridLayerRef.current = createNeutralGridLayer(map);
    }, () => {
      setBaseMapUnavailable(false);
      if (neutralGridLayerRef.current) { map.removeLayer(neutralGridLayerRef.current); neutralGridLayerRef.current = null; }
    });
  }, []);

  useEffect(() => {
    const offline = () => setBaseMapUnavailable(true);
    const online = () => reloadBaseMap();
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    return () => {
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, [reloadBaseMap]);

  useEffect(() => {
    if (mapInstanceRef.current) reloadBaseMap();
  }, [reloadBaseMap]);

  const { geoFiles, reviewLayers, expectedLayerIds, mappedAreaM2, isLoading, isError } = useClienteMapa(clienteId);
  const geoFilesRef = useRef(geoFiles);
  useEffect(() => { geoFilesRef.current = geoFiles; }, [geoFiles]);

  const uploadFileMutation = useMutation({
    mutationFn: async ({ file, expectedLayerIds }: { file: File; expectedLayerIds: string[] }) => {
      const formData = new FormData();
      formData.append('clienteId', clienteId);
      formData.append('category', 'Mapas');
      formData.append('uploadPurpose', 'vector-survey');
      formData.append('expectedClientMapLayerIds', JSON.stringify(expectedLayerIds));
      formData.append('file', file);

      const res = await apiFetch('/api/arquivos/upload/stream', {
        method: 'POST',
        body: formData
      });
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Erro desconhecido');
      }
      return res.json();
    },
    onSuccess: (response) => {
      const layers = Array.isArray(response?.geospatialLayers) ? response.geospatialLayers as ClienteGeoFileItem[] : [];
      const attention = layers.find((layer) => layer.status === 'needs_crs' || layer.status === 'needs_review');
      const failed = layers.find((layer) => layer.status === 'error');
      if (failed) toast.error(`Arquivo armazenado, mas a camada não foi processada: ${failed.errorMessage || 'verifique o arquivo.'}`);
      else if (attention) toast.warning('O levantamento precisa de revisão antes de entrar no mapa.');
      else if (layers.length) toast.success('Levantamento vetorial processado e posicionado no mapa.');
    },
    onError: (err: Error) => {
      toast.error(`Não foi possível importar o levantamento vetorial: ${err.message}`);
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['cliente-arquivos', clienteId] }),
        queryClient.invalidateQueries({ queryKey: ['cliente-geo', clienteId] }),
        queryClient.invalidateQueries({ queryKey: ['cliente-central-arquivos', clienteId] }),
        queryClient.invalidateQueries({ queryKey: ['cliente-historico', clienteId] })
      ]);
      uploadInProgress.current = false;
      setIsUploading(false);
    }
  });

  const processLayerMutation = useMutation({
    mutationFn: async (layer: ClienteGeoFileItem) => {
      const sameDocument = new Set((queryClient.getQueryData<ClienteGeoFileItem[]>(['cliente-geo', clienteId]) ?? [])
        .filter((item) => item.documentId === layer.documentId).map((item) => item.id));
      const res = await apiFetch(`/api/arquivos/geospatial/${layer.documentId}/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCrs: crsSelections[layer.documentId] || layer.sourceCrs || 'EPSG:4326',
          axisOrder: axisSelections[layer.documentId] || 'longitude-latitude',
          expectedClientMapLayerIds: expectedLayerIds.filter((id) => !sameDocument.has(id))
        })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Não foi possível atualizar o levantamento.');
    },
    onError: (error: Error) => toast.error(error.message),
    onMutate: (layer) => {
      setProcessingDocumentId(layer.documentId);
      setProcessingProgress({ stage: 'enviado', progress: 0 });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: ['cliente-geo', clienteId] });
      setProcessingDocumentId(null);
      setProcessingProgress(null);
    }
  });

  useEffect(() => {
    if (!processingDocumentId) return undefined;
    let active = true;
    const refresh = async () => {
      const response = await apiFetch(`/api/arquivos/geospatial/process/${processingDocumentId}/progress`);
      if (!active || !response.ok) return;
      setProcessingProgress(await response.json());
    };
    void refresh();
    const interval = window.setInterval(() => void refresh(), 500);
    return () => { active = false; window.clearInterval(interval); };
  }, [processingDocumentId]);

  const startUpload = (upload: { file: File; expectedLayerIds: string[] }) => {
    if (uploadInProgress.current) return;
    uploadInProgress.current = true;
    setIsUploading(true);
    uploadFileMutation.mutate(upload);
  };

  const requestUpload = (file: File) => {
    const upload = { file, expectedLayerIds };
    if (geoFiles.length) setPendingUpload(upload);
    else startUpload(upload);
  };

  const handleFiles = async (files: File[]) => {
    if (!files.length || pendingUpload || uploadInProgress.current || processLayerMutation.isPending || isLoading || isError) return;
    const componentExtensions = new Set<string>(SHAPEFILE_COMPONENT_EXTENSIONS);
    const components = files.filter((file) => componentExtensions.has(fileExtension(file.name)));
    if (components.length) {
      const grouped = new Map<string, Set<string>>();
      for (const file of components) {
        const extension = fileExtension(file.name);
        const base = file.name.slice(0, -extension.length).toLocaleLowerCase('pt-BR');
        grouped.set(base, new Set([...(grouped.get(base) || []), extension]));
      }
      const incomplete = [...grouped.entries()].filter(([, extensions]) => !extensions.has('.shp') || !extensions.has('.shx'));
      if (incomplete.length) {
        toast.error(`Shapefile incompleto: ${incomplete.map(([base, extensions]) => `${base} (${extensions.has('.shp') ? 'falta .shx' : 'falta .shp'})`).join('; ')}.`);
        return;
      }
      const { zipSync } = await import('fflate');
      const entries: Record<string, Uint8Array> = {};
      for (const file of components) entries[file.name] = new Uint8Array(await file.arrayBuffer());
      const zip = zipSync(entries, { level: 6 });
      const packaged = new File([zip], `${components[0].name.replace(/\.[^.]+$/, '')}-shapefile.zip`, { type: 'application/zip' });
      requestUpload(packaged);
      return;
    }
    const file = files[0];
    const classification = classifyVectorSurveyFileName(file.name);
    if (classification === 'raster') {
      toast.error(RASTER_SURVEY_GUIDANCE);
      return;
    }
    if (classification === 'mbtiles') {
      toast.error(MBTILES_SURVEY_GUIDANCE);
      return;
    }
    if (classification !== 'vector') {
      toast.error(VECTOR_SURVEY_GUIDANCE);
      return;
    }
    requestUpload(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFiles(Array.from(e.dataTransfer.files));
    }
  };

  useEffect(() => {
    let resizeObserver: ResizeObserver | null = null;
    let resizeFrame = 0;

    if (isLoading) return undefined;

    if (mapContainerRef.current && !mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: false
      }).setView([-15.793889, -47.882778], 4);

      const layerGroup = L.layerGroup().addTo(map);
      geojsonLayerGroupRef.current = layerGroup;
      mapInstanceRef.current = map;
      reloadBaseMap();

      const refreshDisplayLevel = async () => {
        const zoom = map.getZoom();
        const bounds = map.getBounds();
        const bbox = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()].join(',');
        const scalableLayers = geoFilesRef.current.filter((layer) => layer.simplifiedForDisplay);
        if (!scalableLayers.length) return;
        const entries = await Promise.all(scalableLayers.map(async (layer) => {
          const response = await apiFetch(`/api/arquivos/geospatial/${layer.id}/display?zoom=${zoom}&bbox=${encodeURIComponent(bbox)}`);
          const body = await response.json().catch(() => ({}));
          return [layer.id, response.ok ? body.data || null : null] as const;
        }));
        setDisplayDataByLayer((current) => ({ ...current, ...Object.fromEntries(entries) }));
      };
      map.on('zoomend', refreshDisplayLevel);
      map.on('moveend', refreshDisplayLevel);

      const scheduleMapResize = () => {
        window.cancelAnimationFrame(resizeFrame);
        resizeFrame = window.requestAnimationFrame(() => map.invalidateSize({ pan: false }));
      };

      resizeObserver = new ResizeObserver(scheduleMapResize);
      resizeObserver.observe(mapContainerRef.current);
      if (mapContainerRef.current.parentElement) {
        resizeObserver.observe(mapContainerRef.current.parentElement);
      }
      window.addEventListener('resize', scheduleMapResize);

      scheduleMapResize();

      return () => {
        window.removeEventListener('resize', scheduleMapResize);
        resizeObserver?.disconnect();
        window.cancelAnimationFrame(resizeFrame);
        if (mapInstanceRef.current) {
          mapInstanceRef.current.off('zoomend', refreshDisplayLevel);
          mapInstanceRef.current.off('moveend', refreshDisplayLevel);
          mapInstanceRef.current.remove();
          mapInstanceRef.current = null;
          baseTileLayerRef.current = null;
          neutralGridLayerRef.current = null;
        }
      };
    }

    return undefined;
  }, [reloadBaseMap, isLoading]);

  useEffect(() => {
    if (!mapInstanceRef.current || !geojsonLayerGroupRef.current) return;

    geojsonLayerGroupRef.current.clearLayers();
    geojsonLayersRef.current.clear();

    const bounds = L.latLngBounds([]);
    let hasData = false;

    geoFiles.forEach((feature) => {
      try {
        const displayData = displayDataByLayer[feature.id] || feature.data;
        if (!displayData) return;
        const layerColor = feature.color || '#7c3aed';
        const layerOpacity = typeof feature.opacity === 'number' ? feature.opacity : 0.75;
        const layer = L.geoJSON(displayData as Parameters<typeof L.geoJSON>[0], {
          style: (item) => item?.properties?.__geogestor_invalid ? {
            color: '#dc2626', weight: 4, opacity: 1, fillColor: '#fca5a5', fillOpacity: 0.45, dashArray: '7 5'
          } : {
            color: layerColor, weight: 3, opacity: layerOpacity, fillColor: layerColor,
            fillOpacity: Math.min(0.5, layerOpacity * 0.35)
          },
          pointToLayer: (_feature, latlng) => L.circleMarker(latlng, {
            radius: 6,
            color: layerColor,
            weight: 2,
            fillColor: layerColor,
            fillOpacity: layerOpacity
          }),
          onEachFeature: (item, layerItem) => {
            const popup = document.createElement('div');
            const title = document.createElement('strong');
            title.textContent = String(item.properties?.name || feature.fileName);
            popup.appendChild(title);
            const issues = Array.isArray(item.properties?.__geogestor_issues) ? item.properties.__geogestor_issues : [];
            if (issues.length) {
              const message = document.createElement('p');
              message.className = 'mt-1 text-red-700';
              message.textContent = `Problema topológico: ${issues.join(' ')}`;
              popup.appendChild(message);
            }
            layerItem.bindPopup(popup);
          }
        });

        geojsonLayerGroupRef.current?.addLayer(layer);
        if (feature.id) geojsonLayersRef.current.set(feature.id, layer);
        if (layer.getBounds && typeof layer.getBounds === 'function') {
          const lBounds = layer.getBounds();
          if (lBounds && lBounds.isValid && lBounds.isValid()) {
            bounds.extend(lBounds);
          }
        }
        hasData = true;
      } catch (err) {
        console.warn('Erro ao carregar GeoJSON no mapa:', feature?.fileName, err);
      }
    });

    setHasFittableGeometry(bounds.isValid());
    if (hasData && bounds.isValid()) {
      mapInstanceRef.current.fitBounds(bounds, { padding: [42, 42] });
    } else {
      mapInstanceRef.current.setView([-15.793889, -47.882778], 4);
    }

    setTimeout(() => mapInstanceRef.current?.invalidateSize(), 0);
  }, [displayDataByLayer, geoFiles]);

  const fitSurvey = () => {
    const bounds = L.latLngBounds([]);
    geojsonLayersRef.current.forEach((layer) => {
      const current = layer.getBounds();
      if (current.isValid()) bounds.extend(current);
    });
    if (bounds.isValid()) mapInstanceRef.current?.fitBounds(bounds, { padding: [42, 42], maxZoom: 18 });
  };

  return (
    <div className={`geo-card flex w-full min-w-0 flex-col self-start overflow-hidden ${className}`}>
      <input type="file" ref={fileInputRef} className="hidden" accept={VECTOR_SURVEY_ACCEPT} multiple aria-label="Selecionar levantamento vetorial" onChange={(event) => { if (event.target.files?.length) void handleFiles(Array.from(event.target.files)); event.target.value = ''; }} />

      <div
        className={cn('relative w-full min-w-0 flex-none bg-zinc-950', geoFiles.length ? 'h-[520px] xl:h-[560px]' : 'h-[250px]')}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <MapBaseNotice unavailable={baseMapUnavailable} onRetry={reloadBaseMap} mode="online" />
        <div ref={mapContainerRef} role="region" aria-label={`Mapa das propriedades de ${clienteNome}${mappedAreaM2 > 0 ? `, com ${formatAreaValue(mappedAreaM2, 'ha')} hectares mapeados` : ''}`} className="h-full w-full min-w-0" />
        <div className="absolute left-3 top-[84px] z-[950] flex flex-col gap-2" title={hasFittableGeometry ? 'Enquadrar levantamento' : 'Nenhuma geometria disponível para enquadrar'}>
          <button type="button" onClick={fitSurvey} disabled={!hasFittableGeometry} aria-label="Enquadrar levantamento" className="geo-focus-ring flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-300 bg-white text-zinc-800 shadow-sm hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-white dark:hover:bg-zinc-800">
            <Crosshair aria-hidden="true" size={18} />
          </button>
        </div>
        {geoFiles.length > 0 && !isDragging && !isUploading && !isError && (
          <button type="button" onClick={() => fileInputRef.current?.click()} className={cn(primarySmallActionButtonClass, 'absolute right-3 top-3 z-[800] shadow-lg')}>
            <UploadSimple aria-hidden="true" size={16} /> Importar levantamento
          </button>
        )}

        {/* Drag & Drop Overlay */}
        <AnimatePresence>
          {isDragging && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[1000] flex items-center justify-center bg-brand-primary-900/40 backdrop-blur-sm"
            >
              <div className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-brand-primary-300 bg-zinc-950/40 p-8 text-center shadow-2xl backdrop-blur-md">
                <UploadSimple className="h-12 w-12 text-white mb-4 mx-auto animate-bounce" weight="duotone" aria-hidden="true" />
                <p className="text-xl font-bold text-white">Solte o levantamento vetorial aqui</p>
                <p className="mt-2 text-sm text-brand-primary-100">KML, KMZ, GeoJSON, Shapefile ZIP ou GeoPackage vetorial</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Uploading State Overlay */}
        <AnimatePresence>
          {isUploading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[1000] flex items-center justify-center bg-zinc-950/60 backdrop-blur-sm"
            >
              <div className="flex flex-col items-center justify-center">
                <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.5, ease: 'linear' }}>
                  <Spinner className="mx-auto mb-4 h-10 w-10 text-brand-primary-400" aria-hidden="true" />
                </motion.div>
                <p className="text-base font-bold text-white" aria-live="polite">Processando levantamento…</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Empty State */}
        {!isLoading && !isError && geoFiles.length === 0 && !isDragging && !isUploading && (
          <div className="absolute inset-0 z-[900] flex items-center justify-center bg-zinc-950/70 px-6 text-center backdrop-blur-[2px]">
            <div className="geo-surface-raised max-w-md rounded-xl px-6 py-5">
              <MapTrifold weight="duotone" className="mx-auto mb-2 h-8 w-8 text-zinc-400" aria-hidden="true" />
              <p className="text-base font-bold text-zinc-950 dark:text-white">Nenhum levantamento cadastrado</p>
              <p className="mx-auto mt-1 text-xs font-medium leading-relaxed text-zinc-600 dark:text-zinc-300">
                Importe KML, KMZ, GeoJSON, Shapefile ZIP ou GeoPackage vetorial.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={cn(primarySmallActionButtonClass, 'mt-3 w-full')}
              >
                <UploadSimple className="h-4 w-4" weight="bold" aria-hidden="true" />
                Selecionar levantamento vetorial
              </button>
            </div>
          </div>
        )}
      </div>
      {isError && <p role="alert" className="p-4 text-sm text-red-600 dark:text-red-400">Não foi possível consultar o mapa atual. Recarregue a página para tentar novamente.</p>}
      {reviewLayers.length > 0 && <section aria-labelledby="client-map-layers-title" className="border-t border-brand-border bg-white/90 p-4 dark:bg-zinc-900/80">
        <div className="mb-3">
          <h2 id="client-map-layers-title" className="text-sm font-semibold text-zinc-950 dark:text-white">Levantamento a revisar</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">Confira o arquivo ou ajuste o sistema de referência antes de exibir o levantamento.</p>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {reviewLayers.map((layer) => {
            const needsCrs = layer.status === 'needs_crs';
            const needsReview = layer.status === 'needs_review';
            const statusLabel = layer.status === 'error' ? 'Erro'
              : needsCrs ? 'SRC necessário'
                : needsReview ? 'Revisão necessária'
                  : 'Processada';
            const selectedCrs = crsSelections[layer.documentId] || layer.sourceCrs || 'EPSG:4326';
            const crsSearch = (crsSearches[layer.documentId] || '').trim().toLocaleLowerCase('pt-BR');
            const filteredCrs = crsCatalog.filter((item) => !crsSearch
              || `${item.code} ${item.name} ${item.datum} ${item.zone || ''}`.toLocaleLowerCase('pt-BR').includes(crsSearch))
              .sort((left, right) => {
                const rank = (code: string) => favoriteCrs.includes(code) ? 0 : recentCrs.includes(code) ? 1 : 2;
                return rank(left.code) - rank(right.code) || left.code.localeCompare(right.code);
              });
            const crsPreview = crsPreviews[layer.documentId];
            return (
              <article key={layer.id || `${layer.fileName}-${layer.name}`} className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-950/70">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{layer.name || layer.fileName}</p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {(layer.format || layer.type).toUpperCase()} · {layer.sourceEpsg ? `EPSG:${layer.sourceEpsg}` : layer.sourceCrs || 'SRC não informado'} · {layer.featureCount || 0} feição(ões) · {layer.vertexCount || 0} vértices
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">SRC: {layer.sourceDetection || 'origem não informada'} · confiança {layer.crsConfidence === 'high' ? 'alta' : layer.crsConfidence === 'medium' ? 'média' : 'baixa'}{layer.simplifiedForDisplay ? ' · visualização simplificada' : ''}</p>
                  </div>
                  <span className={cn('geo-badge-base shrink-0', layer.status === 'error' ? 'geo-badge-danger' : needsCrs || needsReview ? 'geo-badge-warning' : 'geo-badge-success')}>
                    {statusLabel}
                  </span>
                </div>

                {(layer.errorMessage || (layer.warnings && layer.warnings.length > 0)) && (
                  <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs leading-5 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                    {layer.errorMessage || layer.warnings?.join(' ')}
                  </div>
                )}
                {processingDocumentId === layer.documentId && processingProgress && (
                  <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-100" role="status" aria-live="polite">
                    <div className="flex items-center justify-between gap-3">
                      <strong>{({ enviado: 'Enviado', validando: 'Validando', processando: 'Processando', reprojetando: 'Reprojetando', preparando_visualizacao: 'Preparando visualização', concluido: 'Concluído', erro: 'Erro' } as Record<string, string>)[processingProgress.stage] || processingProgress.stage}</strong>
                      <span>{Math.round(processingProgress.progress)}%</span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-indigo-100 dark:bg-indigo-950"><div className="h-full bg-indigo-600 transition-[width]" style={{ width: `${Math.max(0, Math.min(100, processingProgress.progress))}%` }} /></div>
                    {!processingProgress.cancelRequested && !['concluido', 'erro'].includes(processingProgress.stage) && (
                      <button type="button" className="mt-2 font-semibold underline" onClick={async () => {
                        const response = await apiFetch(`/api/arquivos/geospatial/process/${layer.documentId}/cancel`, { method: 'POST' });
                        if (response.ok) setProcessingProgress((current) => current ? { ...current, cancelRequested: true } : current);
                      }}>Cancelar com segurança</button>
                    )}
                    {processingProgress.cancelRequested && <p className="mt-2">Cancelamento solicitado; a etapa atômica atual será finalizada antes da interrupção.</p>}
                  </div>
                )}
                {Boolean(layer.topologyIssues?.length) && (
                  <details className="mt-2 rounded-lg border border-zinc-200 bg-white p-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                    <summary className="cursor-pointer font-semibold text-zinc-800 dark:text-zinc-100">Validação topológica · {layer.topologyIssues?.length} ocorrência(s)</summary>
                    <ul className="mt-2 space-y-1 text-zinc-600 dark:text-zinc-300">
                      {layer.topologyIssues?.slice(0, 25).map((issue, index) => <li key={`${issue.code}-${index}`}><strong>{issue.severity === 'blocking' ? 'Erro' : issue.severity === 'warning' ? 'Alerta' : 'Informação'}:</strong> {issue.message}{issue.featureIndex !== undefined ? ` · feição ${issue.featureIndex + 1}` : ''}</li>)}
                    </ul>
                  </details>
                )}
                {(needsCrs || needsReview) && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-300 sm:col-span-2">
                      Pesquisar SRC brasileiro
                      <SearchField
                        value={crsSearches[layer.documentId] || ''}
                        placeholder="Ex.: SIRGAS, SAD69, 31982 ou UTM 22S"
                        onChange={(event) => setCrsSearches((current) => ({ ...current, [layer.documentId]: event.target.value }))}
                      />
                    </label>
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Sistema de Referência de Coordenadas
                      <span className="mt-1 flex gap-1">
                        <FormSelect
                          aria-label="Sistema de Referência de Coordenadas"
                          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-2 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                          value={selectedCrs}
                          onChange={(event) => {
                            setCrsSelections((current) => ({ ...current, [layer.documentId]: event.target.value }));
                            setCrsPreviews((current) => ({ ...current, [layer.documentId]: null }));
                          }}
                        >
                          {!filteredCrs.some((item) => item.code === selectedCrs) && <option value={selectedCrs}>{selectedCrs} · definição selecionada</option>}
                          {filteredCrs.map((item) => <option key={item.code} value={item.code}>{favoriteCrs.includes(item.code) ? '★ ' : recentCrs.includes(item.code) ? '◷ ' : ''}{item.code} · {item.name}</option>)}
                        </FormSelect>
                        <button type="button" className="w-10 rounded-lg border border-zinc-300 bg-white text-base text-amber-500 dark:border-zinc-700 dark:bg-zinc-900" aria-label={favoriteCrs.includes(selectedCrs) ? 'Remover SRC dos favoritos' : 'Adicionar SRC aos favoritos'} title={favoriteCrs.includes(selectedCrs) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} onClick={() => setFavoriteCrs((current) => current.includes(selectedCrs) ? current.filter((item) => item !== selectedCrs) : [selectedCrs, ...current])}>{favoriteCrs.includes(selectedCrs) ? '★' : '☆'}</button>
                      </span>
                    </label>
                    <label className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
                      Ordem dos eixos
                      <FormSelect
                        aria-label="Ordem dos eixos"
                        className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-2 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                        value={axisSelections[layer.documentId] || 'longitude-latitude'}
                        onChange={(event) => {
                          setAxisSelections((current) => ({ ...current, [layer.documentId]: event.target.value as 'longitude-latitude' | 'latitude-longitude' }));
                          setCrsPreviews((current) => ({ ...current, [layer.documentId]: null }));
                        }}
                      >
                        <option value="longitude-latitude">Longitude / latitude</option>
                        <option value="latitude-longitude">Latitude / longitude</option>
                      </FormSelect>
                    </label>
                    <details className="rounded-lg border border-zinc-200 bg-white p-2 text-xs dark:border-zinc-800 dark:bg-zinc-900 sm:col-span-2">
                      <summary className="cursor-pointer font-semibold text-zinc-700 dark:text-zinc-200">Definição técnica manual (EPSG, PROJ ou WKT)</summary>
                      <textarea
                        className="mt-2 min-h-20 w-full rounded-lg border border-zinc-300 bg-white px-2 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
                        value={selectedCrs}
                        maxLength={16_384}
                        onChange={(event) => {
                          setCrsSelections((current) => ({ ...current, [layer.documentId]: event.target.value }));
                          setCrsPreviews((current) => ({ ...current, [layer.documentId]: null }));
                        }}
                        aria-label="Definição manual do sistema de referência"
                      />
                      <p className="mt-1 text-zinc-500">A definição é validada no backend e nunca altera o arquivo original.</p>
                    </details>
                    <button type="button" className={secondarySmallActionButtonClass} disabled={crsPreviewMutation.isPending} onClick={() => crsPreviewMutation.mutate(layer)}>
                      {crsPreviewMutation.isPending ? <Spinner className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />} Pré-visualizar resultado
                    </button>
                    <button type="button" className={primarySmallActionButtonClass} disabled={processLayerMutation.isPending || isUploading || !crsPreview} onClick={() => processLayerMutation.mutate(layer)}>
                      Confirmar SRC e processar
                    </button>
                    {!crsPreview && <p className="text-xs text-zinc-500 sm:col-span-2">Gere a prévia para habilitar a confirmação e evitar posicionamentos acidentais.</p>}
                    {crsPreview && (
                      <div className={cn('rounded-lg border p-3 text-xs sm:col-span-2', crsPreview.layers.every((item) => item.overlapsBrazil) ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100' : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100')}>
                        <p className="font-semibold">Prévia sem gravação · {crsPreview.layers.length} camada(s)</p>
                        {crsPreview.layers.map((item) => (
                          <div key={item.name} className="mt-2">
                            <p><strong>{item.name}:</strong> centro {item.representativePoint.latitude.toFixed(6)}, {item.representativePoint.longitude.toFixed(6)} · bbox {item.bbox.map((value) => value.toFixed(5)).join(', ')}</p>
                            <p>{item.featureCount.toLocaleString('pt-BR')} feições · {item.vertexCount.toLocaleString('pt-BR')} vértices · {item.overlapsBrazil ? 'intercepta o Brasil' : 'fora da extensão esperada para o Brasil'}</p>
                            {item.axisComparison && <p className="mt-1">Comparação de eixos: {item.axisComparison.map((axis) => `${axis.axisOrder === 'longitude-latitude' ? 'lon/lat' : 'lat/lon'} = ${axis.representativePoint.latitude.toFixed(4)}, ${axis.representativePoint.longitude.toFixed(4)} (${axis.overlapsBrazil ? 'Brasil' : 'fora'})`).join(' · ')}</p>}
                            {item.warnings.length > 0 && <p className="mt-1">{item.warnings.join(' ')}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              </article>
            );
          })}
        </div>
      </section>}
      <ConfirmDialog
        isOpen={Boolean(pendingUpload)}
        onClose={() => setPendingUpload(null)}
        title="Substituir a camada atual?"
        description={`O arquivo “${pendingUpload?.file.name ?? ''}” substituirá a camada atual após ser processado. O arquivo anterior ficará em Arquivos.`}
        confirmText="Substituir camada"
        variant="warning"
        onConfirm={() => {
          if (!pendingUpload) return;
          startUpload(pendingUpload);
          setPendingUpload(null);
        }}
      />
    </div>
  );
}
