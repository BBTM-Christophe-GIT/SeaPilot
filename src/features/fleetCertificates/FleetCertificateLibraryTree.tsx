import {
  CalendarPlus, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, FileText, Folder, Pencil, Plus, RefreshCw, Ship, Trash2, TriangleAlert,
} from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { compareFleetAssets, normalizeFleetName } from '../fleet/fleetDisplay';
import type { FleetVessel } from '../fleet/fleetQueries';
import {
  getEffectiveFleetCertificateStatus, getFleetCertificateStatusLabel,
  type FleetCertificateRecord,
} from './fleetCertificateQueries';
import {
  getFleetCertificateCategoryPath,
  type FleetCertificateCategoryIndex,
  type FleetCertificateCategoryOption,
} from './fleetCertificateCategories';
import { FLEET_FINDING_STATUS_LABELS, type FleetCertificateFinding } from './fleetCertificateFindings';
import { FleetLibraryAssetRow } from './FleetLibraryAssetRow';

interface VesselScope {
  name: string;
  vesselId: number;
}

interface FleetCertificateLibraryTreeProps {
  certificates: FleetCertificateRecord[];
  categoryIndex?: FleetCertificateCategoryIndex;
  vesselScope?: VesselScope;
  assets?: readonly FleetVessel[];
  onOpenProfile?: (asset: FleetVessel) => void;
  onClearScope?: () => void;
  selectionScope?: ReadonlySet<number>;
  previewDownload?: FleetCertificateRecord | null;
  compact?: boolean;
  formatDate: (value: string) => string;
  findingCountByCertificate: ReadonlyMap<number, number>;
  findingsByCertificate?: ReadonlyMap<number, FleetCertificateFinding[]>;
  revealMatches: boolean;
  selectedCertificateId?: number | null;
  selectedDocumentIds?: ReadonlySet<number>;
  selectedScopeCategoryKey?: string;
  selectedScopeVesselName?: string;
  canManage?: boolean;
  onDelete?: (certificate: FleetCertificateRecord) => void;
  onEdit?: (certificate: FleetCertificateRecord) => void;
  onAddDocument?: (vesselName: string, categoryKey: string, vesselId: number | null) => void;
  onAddFinding?: (certificate: FleetCertificateRecord) => void;
  onDownload: (certificate: FleetCertificateRecord) => void;
  onRenew?: (certificate: FleetCertificateRecord) => void;
  onSchedule?: (certificate: FleetCertificateRecord) => void;
  onSelect: (certificate: FleetCertificateRecord) => void;
  onSelectCategory?: (vesselName: string, categoryKey: string, categoryLabel: string, vesselId?: number | null) => void;
  onSelectVessel?: (vesselName: string, vesselId?: number | null) => void;
  onOpenFinding?: (certificate: FleetCertificateRecord, findingId: number) => void;
  onDownloadSelected?: () => void;
  onClearSelection?: () => void;
  onToggleAllSelection?: (selected: boolean, certificateIds: number[]) => void;
  onToggleSelection?: (certificateId: number) => void;
}

export interface FleetCertificateLibraryCategoryBranch {
  key: string;
  categoryKey: string;
  label: string;
  certificates: FleetCertificateRecord[];
  actionCount: number;
  subcategories: FleetCertificateLibraryCategoryBranch[];
}

export interface FleetCertificateLibraryVesselBranch {
  asset?: FleetVessel;
  key: string;
  name: string;
  vesselId: number | null;
  categories: FleetCertificateLibraryCategoryBranch[];
  documentCount: number;
  expiredCount: number;
  actionCount: number;
}

const frenchSort = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
const EMPTY_SELECTION = new Set<number>();

export function buildFleetCertificateLibraryTree(
  certificates: FleetCertificateRecord[],
  findingCountByCertificate: ReadonlyMap<number, number>,
  categoryIndex?: FleetCertificateCategoryIndex,
  vesselScope?: VesselScope,
  assets?: readonly FleetVessel[],
): FleetCertificateLibraryVesselBranch[] {
  const vessels = new Map<string, { name: string; vesselId: number | null; asset?: FleetVessel; certificates: FleetCertificateRecord[] }>();
  for (const asset of assets ?? []) {
    vessels.set(`${asset.companyId}:${asset.id}`, { name: asset.name, vesselId: asset.id, asset, certificates: [] });
  }

  const scopedName = vesselScope ? normalizeFleetName(vesselScope.name) : '';
  certificates.forEach((certificate) => {
    const vesselId = certificate.vesselId ?? (vesselScope && scopedName === normalizeFleetName(certificate.vesselName)
      ? vesselScope.vesselId : null);
    const name = vesselScope && vesselScope.vesselId === vesselId ? vesselScope.name : certificate.vesselName;
    const key = assets ? `${certificate.companyId}:${vesselId ?? normalizeFleetName(name)}` : String(vesselId ?? name);
    const vessel = vessels.get(key) || { name, vesselId, certificates: [] };
    vessel.certificates.push(certificate);
    vessels.set(key, vessel);
  });

  return Array.from(vessels, ([key, vessel]) => {
    const categories = new Map<string, FleetCertificateLibraryCategoryBranch>();
    function ensureCategory(resolvedCategory: FleetCertificateCategoryOption, parentCategory?: FleetCertificateCategoryOption | null) {
      const topLevelCategory = parentCategory || resolvedCategory;
      const category = categories.get(topLevelCategory.key) || {
        key: `${key}:${topLevelCategory.key}`,
        categoryKey: topLevelCategory.key,
        label: topLevelCategory.label,
        certificates: [],
        actionCount: 0,
        subcategories: [],
      };
      categories.set(topLevelCategory.key, category);
      if (!parentCategory) return { category, branch: category };
      const current = category.subcategories.find((item) => item.categoryKey === resolvedCategory.key);
      if (current) return { category, branch: current };
      const branch: FleetCertificateLibraryCategoryBranch = {
        key: `${key}:${resolvedCategory.key}`, categoryKey: resolvedCategory.key, label: resolvedCategory.label,
        certificates: [], actionCount: 0, subcategories: [],
      };
      category.subcategories.push(branch);
      return { category, branch };
    }
    vessel.certificates.forEach((certificate) => {
      const { category: resolvedCategory, parent } = getFleetCertificateCategoryPath(certificate, categoryIndex);
      const { branch, category } = ensureCategory(resolvedCategory, parent);
      const actionCount = findingCountByCertificate.get(certificate.id) || 0;
      branch.certificates.push(certificate);
      category.actionCount += actionCount;
      if (branch !== category) branch.actionCount += actionCount;
    });

    return {
      key,
      name: vessel.name,
      vesselId: vessel.vesselId,
      asset: vessel.asset,
      categories: Array.from(categories.values())
        .map((category) => ({
          ...category,
          certificates: category.certificates
            .slice()
            .sort((left, right) => frenchSort.compare(left.documentTitle, right.documentTitle)),
          subcategories: category.subcategories
            .map((subcategory) => ({
              ...subcategory,
              certificates: subcategory.certificates
                .slice()
                .sort((left, right) => frenchSort.compare(left.documentTitle, right.documentTitle)),
            }))
            .sort((left, right) => frenchSort.compare(left.label, right.label)),
        }))
        .sort((left, right) => frenchSort.compare(left.label, right.label)),
      documentCount: vessel.certificates.length,
      expiredCount: vessel.certificates.filter(
        (certificate) => getEffectiveFleetCertificateStatus(certificate) === 'expired',
      ).length,
      actionCount: vessel.certificates.reduce(
        (sum, certificate) => sum + (findingCountByCertificate.get(certificate.id) || 0),
        0,
      ),
    };
  }).sort((a, b) => compareFleetAssets(a.asset ?? a, b.asset ?? b));
}

function toggleKey<Key>(current: Set<Key>, key: Key): Set<Key> {
  const next = new Set(current);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export function FleetCertificateLibraryTree({
  certificates,
  categoryIndex,
  vesselScope,
  assets,
  onOpenProfile,
  onClearScope,
  selectionScope,
  previewDownload,
  compact = false,
  formatDate,
  findingCountByCertificate,
  findingsByCertificate,
  revealMatches,
  selectedCertificateId,
  selectedDocumentIds = EMPTY_SELECTION,
  selectedScopeCategoryKey = '',
  selectedScopeVesselName = '',
  canManage = false,
  onAddDocument,
  onAddFinding,
  onDelete,
  onEdit,
  onDownload,
  onRenew,
  onSchedule,
  onSelect,
  onSelectCategory,
  onSelectVessel,
  onOpenFinding,
  onDownloadSelected,
  onClearSelection,
  onToggleAllSelection,
  onToggleSelection,
}: FleetCertificateLibraryTreeProps) {
  const branches = useMemo(
    () => buildFleetCertificateLibraryTree(certificates, findingCountByCertificate, categoryIndex, assets ? undefined : vesselScope, assets),
    [certificates, findingCountByCertificate, categoryIndex, vesselScope, assets],
  );
  const allVesselKeys = useMemo(() => branches.map((vessel) => vessel.key), [branches]);
  const allCategoryKeys = useMemo(
    () => branches.flatMap((vessel) => vessel.categories.flatMap((category) => [
      category.key,
      ...category.subcategories.map((subcategory) => subcategory.key),
    ])),
    [branches],
  );
  const [openVessels, setOpenVessels] = useState<Set<string>>(
    () => revealMatches ? new Set(allVesselKeys) : new Set(),
  );
  const [openCategories, setOpenCategories] = useState<Set<string>>(
    () => revealMatches ? new Set(allCategoryKeys) : new Set(),
  );
  const [openDocuments, setOpenDocuments] = useState<Set<number>>(() => new Set());
  const findingsId = useId();
  const treeRef = useRef<HTMLDivElement>(null);
  const merged = Boolean(assets);

  useLayoutEffect(() => {
    if (!merged || selectedCertificateId != null) return;
    const scroller = treeRef.current?.closest<HTMLElement>('.fcx-unified-library-body');
    if (!scroller) return;
    if (!selectedScopeVesselName) {
      scroller.scrollTop = 0;
      return;
    }
    // A preceding branch may have collapsed above the newly selected vessel.
    const row = treeRef.current?.querySelector('.fcx-asset-row[data-selected="true"]');
    if (!row) return;
    const bounds = scroller.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    if (rect.top < bounds.top || rect.bottom + rect.height > bounds.bottom) {
      scroller.scrollTop += rect.top - bounds.top;
    }
  }, [merged, selectedCertificateId, selectedScopeVesselName, vesselScope?.vesselId]);

  const everythingOpen = allVesselKeys.every((key) => openVessels.has(key))
    && allCategoryKeys.every((key) => openCategories.has(key));
  const downloadableIds = certificates
    .filter(certificate => certificate.storageBucket && certificate.storagePath && (!selectionScope || selectionScope.has(certificate.id)))
    .map(certificate => certificate.id);
  const allDocumentsSelected = downloadableIds.length > 0 && downloadableIds.every((id) => selectedDocumentIds.has(id));

  function toggleAll() {
    if (everythingOpen) {
      onClearScope?.();
      setOpenVessels(new Set());
      setOpenCategories(new Set());
    } else {
      setOpenVessels(new Set(allVesselKeys));
      setOpenCategories(new Set(allCategoryKeys));
    }
  }

  function toggleVessel(vessel: FleetCertificateLibraryVesselBranch) {
    if (assets) {
      setOpenVessels(new Set());
      setOpenCategories(new Set());
    } else {
      setOpenVessels((current) => toggleKey(current, vessel.key));
    }
    if (compact) onSelectVessel?.(vessel.name, vessel.vesselId);
    else onSelectVessel?.(vessel.name);
  }

  function toggleCategory(vessel: FleetCertificateLibraryVesselBranch, category: FleetCertificateLibraryCategoryBranch) {
    const focusingCategory = compact && (selectedScopeCategoryKey !== category.categoryKey || selectedScopeVesselName !== vessel.name);
    setOpenCategories((current) => focusingCategory ? new Set(current).add(category.key) : toggleKey(current, category.key));
    if (compact) onSelectCategory?.(vessel.name, category.categoryKey, category.label, vessel.vesselId);
    else onSelectCategory?.(vessel.name, category.categoryKey, category.label);
  }

  function renderDocuments(category: FleetCertificateLibraryCategoryBranch, isSubcategory = false) {
    return <div className={`fcx-tree-documents${isSubcategory ? ' is-subcategory' : ''}`} role="group">
      {category.certificates.map((certificate) => {
        const state = getEffectiveFleetCertificateStatus(certificate);
        const actionCount = findingCountByCertificate.get(certificate.id) || 0;
        const hasFile = Boolean(certificate.storageBucket && certificate.storagePath);
        const download = previewDownload?.id === certificate.id ? previewDownload : certificate;
        const canDownload = Boolean(download.storageBucket && download.storagePath);
        const documentFindings = findingsByCertificate?.get(certificate.id) ?? [];
        const hasFindings = Boolean(onOpenFinding && documentFindings.length);
        const expandable = compact && hasFindings;
        const findingsOpen = !expandable || openDocuments.has(certificate.id);
        const documentFindingsId = `${findingsId}-${certificate.id}`;
        const documentStatusId = compact ? `${documentFindingsId}-status` : undefined;
        const documentFileId = compact && certificate.fileName ? `${documentFindingsId}-file` : undefined;
        const documentExpiryId = compact && certificate.expiresOn ? `${documentFindingsId}-expiry` : undefined;
        const expiryDate = formatDate(certificate.expiresOn);
        const selectionControl = onToggleSelection ? (
          <input
            aria-label={`Sélectionner ${certificate.documentTitle}`}
            checked={selectedDocumentIds.has(certificate.id)}
            disabled={!hasFile}
            onChange={() => onToggleSelection(certificate.id)}
            title={hasFile ? 'Sélectionner pour le téléchargement' : 'Aucun fichier à télécharger'}
            type="checkbox"
          />
        ) : null;
        const actions = (
          <div className="fcx-library-document-actions">
            {!compact ? selectionControl : null}
            {canManage && onEdit ? <button aria-label={`Modifier ${certificate.documentTitle}`} aria-haspopup="dialog" onClick={() => onEdit(certificate)} title="Modifier les informations" type="button"><Pencil size={15} /></button> : null}
            {canManage && onSchedule ? <button aria-label={`Programmer une visite pour ${certificate.documentTitle}`} onClick={() => onSchedule(certificate)} title="Programmer une visite" type="button"><CalendarPlus size={15} /></button> : null}
            {canManage && onDelete ? <button aria-label={`Supprimer ${certificate.documentTitle}`} className="danger" onClick={() => onDelete(certificate)} title="Supprimer" type="button"><Trash2 size={15} /></button> : null}
            {canManage && onRenew ? <button aria-label={`Renouveler ${certificate.documentTitle}`} onClick={() => onRenew(certificate)} title="Renouveler" type="button"><RefreshCw size={15} /></button> : null}
            {canManage && onAddFinding ? <button aria-label={`Déclarer un écart pour ${certificate.documentTitle}`} onClick={() => onAddFinding(certificate)} title="Déclarer un écart" type="button"><TriangleAlert size={15} /></button> : null}
            <button aria-label={`Télécharger ${certificate.documentTitle}`} disabled={!canDownload} onClick={() => onDownload(download)}
              title={!canDownload ? 'Aucun fichier à télécharger' : download === certificate ? 'Télécharger' : `Télécharger la version affichée (v${download.currentVersionNo})`}
              type="button"><Download size={15} /></button>
          </div>
        );
        const preview = (
          <button
            aria-controls={expandable ? documentFindingsId : undefined}
            aria-describedby={compact ? [documentStatusId, documentFileId, documentExpiryId].filter(Boolean).join(' ') : undefined}
            aria-expanded={expandable ? findingsOpen : undefined}
            aria-label={`Prévisualiser ${certificate.documentTitle}`}
            className="fcx-library-row"
            onClick={() => {
              if (expandable) setOpenDocuments((current) => toggleKey(current, certificate.id));
              onSelect(certificate);
            }}
            title={compact ? [certificate.documentTitle, certificate.fileName, certificate.expiresOn && expiryDate].filter(Boolean).join('\n') : undefined}
            type="button"
          >
            <span>
              {expandable ? <ChevronRight aria-hidden="true" className="fcx-document-disclosure" size={14} /> : null}
              {!compact ? <FileText size={17} /> : null}
              <span>
                <b>{certificate.documentTitle}</b>
                <small className={compact ? 'fcx-document-filename' : undefined} id={documentFileId}>{certificate.fileName || (certificate.status === 'pending_validation' ? 'Document reçu · À valider' : 'Aucun fichier joint')}</small>
                <small className="fcx-mobile-doc-meta" id={documentExpiryId}>{expiryDate}{!compact ? ` · ${getFleetCertificateStatusLabel(state)}` : null}</small>
              </span>
              {actionCount > 0 && <i className="fcx-action-count">{actionCount} à traiter</i>}
            </span>
            <span>{expiryDate}</span>
            <em className={state} id={documentStatusId}>{getFleetCertificateStatusLabel(state)}</em>
          </button>
        );
        const findings = hasFindings ? (
          <section aria-label={`Prescriptions de ${certificate.documentTitle}`} className="fcx-document-findings"
            hidden={!findingsOpen} id={documentFindingsId}>
            {findingsOpen ? (
              <>
                <h4>Prescriptions</h4>
                <ul>{documentFindings.map((finding) => (
                  <li key={finding.id}>
                    <button onClick={() => onOpenFinding?.(certificate, finding.id)} type="button">
                      <span>{finding.title}</span>
                      <small>{FLEET_FINDING_STATUS_LABELS[finding.status]} · {formatDate(finding.treatmentDueOn)}</small>
                    </button>
                  </li>
                ))}</ul>
              </>
            ) : null}
          </section>
        ) : null;
        return <div aria-label={`Document ${certificate.documentTitle}`} key={certificate.id} role="treeitem">
          <div className={`fcx-library-row-wrap${selectedCertificateId === certificate.id ? ' is-selected' : ''}`}>
            {compact ? (
              <>
                <div className="fcx-library-document-header">
                  {selectionControl ? <label className="fcx-library-document-check">{selectionControl}</label> : null}
                  {preview}
                  {actions}
                </div>
                {findings}
              </>
            ) : <>{actions}{preview}</>}
          </div>
          {!compact ? findings : null}
        </div>;
      })}
    </div>;
  }

  if (!branches.length) {
    if (!selectedDocumentIds.size) return <div className="fcx-library-empty"><FileText size={20} />
      {assets ? 'Aucun résultat pour ces filtres.' : 'Aucun document ne correspond aux filtres.'}</div>;
  }

  return <>
    <div className="fcx-tree-toolbar">
      {!compact ? <span>Classement&nbsp;: <b>Navire</b><i>›</i><b>Catégorie</b><i>›</i><b>Sous-catégorie</b><i>›</i><b>Document</b></span> : null}
      <div className="fcx-tree-toolbar-actions">
        {onToggleAllSelection ? <label className="fcx-select-all"><input checked={allDocumentsSelected} disabled={!downloadableIds.length} onChange={(event) => onToggleAllSelection(event.target.checked, downloadableIds)} type="checkbox" /> Sélectionner la liste</label> : null}
        {onDownloadSelected ? <button aria-label={selectedDocumentIds.size ? `Télécharger (${selectedDocumentIds.size})` : 'Télécharger'} disabled={!selectedDocumentIds.size} onClick={onDownloadSelected} type="button"><Download size={15} /> {selectedDocumentIds.size > 1 ? 'Télécharger le ZIP' : 'Télécharger'}</button> : null}
        {onClearSelection && selectedDocumentIds.size ? <button onClick={onClearSelection} type="button">Effacer la sélection</button> : null}
        <button onClick={toggleAll} type="button">
          {everythingOpen ? <ChevronsDownUp size={15} /> : <ChevronsUpDown size={15} />}
          {everythingOpen ? 'Tout replier' : 'Tout déplier'}
        </button>
      </div>
    </div>
    <div className="fcx-library-head"><span>Arborescence documentaire</span><span>Échéance</span><span>État</span><span /></div>
    <div className="fcx-tree" ref={treeRef} role="tree" aria-label="Documents classés par navire et catégorie">
      {branches.map((vessel) => {
        const selected = Boolean(selectedScopeVesselName) && (vesselScope && vessel.vesselId != null
          ? vesselScope.vesselId === vessel.vesselId : vessel.name === selectedScopeVesselName);
        const vesselOpen = (compact && selected) || openVessels.has(vessel.key);
        return <div aria-label={`${vessel.asset?.assetKind === 'office' ? 'Bureau' : vessel.asset?.assetKind === 'quay' ? 'Quai' : 'Navire'} ${vessel.name}`} className="fcx-tree-vessel" key={vessel.key} role="treeitem" aria-expanded={vesselOpen}>
          {onOpenProfile ? <FleetLibraryAssetRow branch={vessel} expanded={vesselOpen} selected={selected}
            onSelect={() => toggleVessel(vessel)} onOpenProfile={onOpenProfile} />
            : !(compact && selected) ? <button className={`fcx-tree-vessel-row${selectedScopeVesselName === vessel.name && !selectedScopeCategoryKey ? ' is-scope-selected' : ''}`} onClick={() => toggleVessel(vessel)} type="button">
            <ChevronRight className={vesselOpen ? 'is-open' : ''} size={17} />
            <span className="fcx-tree-icon vessel"><Ship size={17} /></span>
            <strong>{vessel.name}</strong>
            <span className="fcx-tree-vessel-stats">
              {vessel.actionCount > 0 && <em className="fcx-action-count">{vessel.actionCount} à traiter</em>}
              {vessel.expiredCount > 0 && <em>{vessel.expiredCount} échu{vessel.expiredCount > 1 ? 's' : ''}</em>}
              <small>{vessel.documentCount} document{vessel.documentCount > 1 ? 's' : ''}</small>
            </span>
          </button> : null}
          {vesselOpen && <div className="fcx-tree-children" role="group">
            {vessel.categories.length === 0 && <p className="fcx-asset-empty">Aucun document pour cet élément.</p>}
            {vessel.categories.map((category) => {
              const categoryOpen = openCategories.has(category.key);
              const categoryDocumentCount = category.certificates.length + category.subcategories.reduce(
                (total, subcategory) => total + subcategory.certificates.length,
                0,
              );
              return <div aria-label={`Catégorie ${category.label}`} className="fcx-tree-category" key={category.key} role="treeitem" aria-expanded={categoryOpen}>
                <div className="fcx-category-with-actions"><button className={`fcx-tree-category-row${selectedScopeVesselName === vessel.name && selectedScopeCategoryKey === category.categoryKey ? ' is-scope-selected' : ''}`} onClick={() => toggleCategory(vessel, category)} type="button">
                  <ChevronRight className={categoryOpen ? 'is-open' : ''} size={16} />
                  <span className="fcx-tree-icon category"><Folder size={16} /></span>
                  <strong>{category.label}</strong>
                  {category.actionCount > 0 && <em className="fcx-action-count">{category.actionCount} à traiter</em>}
                  <small>{categoryDocumentCount} document{categoryDocumentCount > 1 ? 's' : ''}</small>
                </button>{onAddDocument ? <button className="fcx-category-add sp-button sp-button--secondary" aria-label={`Ajouter un document dans ${category.label}`} onClick={() => onAddDocument(vessel.name, category.categoryKey, vessel.vesselId)} type="button"><Plus size={16} aria-hidden="true" /></button> : null}</div>
                {categoryOpen && <div role="group">
                  {category.certificates.length ? renderDocuments(category) : null}
                  {category.subcategories.map((subcategory) => {
                    const subcategoryOpen = openCategories.has(subcategory.key);
                    return <div aria-label={`Sous-catégorie ${subcategory.label}`} className="fcx-tree-subcategory" key={subcategory.key} role="treeitem" aria-expanded={subcategoryOpen}>
                      <div className="fcx-category-with-actions"><button className={`fcx-tree-subcategory-row${selectedScopeVesselName === vessel.name && selectedScopeCategoryKey === subcategory.categoryKey ? ' is-scope-selected' : ''}`} onClick={() => toggleCategory(vessel, subcategory)} type="button">
                        <ChevronRight className={subcategoryOpen ? 'is-open' : ''} size={15} />
                        <span className="fcx-tree-icon subcategory"><Folder size={15} /></span>
                        <strong>{subcategory.label}</strong>
                        {subcategory.actionCount > 0 && <em className="fcx-action-count">{subcategory.actionCount} à traiter</em>}
                        <small>{subcategory.certificates.length} document{subcategory.certificates.length > 1 ? 's' : ''}</small>
                      </button>{onAddDocument ? <button className="fcx-category-add sp-button sp-button--secondary" aria-label={`Ajouter un document dans ${subcategory.label}`} onClick={() => onAddDocument(vessel.name, subcategory.categoryKey, vessel.vesselId)} type="button"><Plus size={16} aria-hidden="true" /></button> : null}</div>
                      {subcategoryOpen ? renderDocuments(subcategory, true) : null}
                    </div>;
                  })}
                </div>}
              </div>;
            })}
          </div>}
        </div>;
      })}
    </div>
  </>;
}
