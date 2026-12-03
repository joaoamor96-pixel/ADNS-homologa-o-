import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FamilyRecord, MemberRecord } from '../types/adns';
import {
  formatCongregationDisplay,
  memberMatchesCongregationFilter,
  UNINFORMED_CONGREGATION_FILTER,
  UNINFORMED_CONGREGATION_LABEL,
} from './congregationUtils';
import { formatDateBr, formatDateTimeBr } from './dateUtils';
import { formatGenderLabel, resolveMemberGender } from './familyNameUtils';

export interface MembersPdfReportOptions {
  congregationFilter?: string;
  congregationLabel?: string;
  emittedAt?: Date;
}

export function sortMembersAlphabetically(
  members: MemberRecord[],
): MemberRecord[] {
  const uniqueMap = new Map<string, MemberRecord>();
  for (const member of members) {
    if (!member?.id) continue;
    if (!uniqueMap.has(member.id)) {
      uniqueMap.set(member.id, member);
    }
  }

  return Array.from(uniqueMap.values()).sort((a, b) =>
    a.fullName.localeCompare(b.fullName, 'pt-BR', { sensitivity: 'base' }),
  );
}

function resolveReportScope(
  members: MemberRecord[],
  options?: MembersPdfReportOptions,
): {
  filteredMembers: MemberRecord[];
  isFiltered: boolean;
  scopeLabel: string;
} {
  const filterKey = options?.congregationFilter;
  if (!filterKey || filterKey === 'ALL') {
    return {
      filteredMembers: members,
      isFiltered: false,
      scopeLabel: 'Todas',
    };
  }

  const filteredMembers = members.filter((m) =>
    memberMatchesCongregationFilter(m.congregation, filterKey),
  );
  const scopeLabel =
    filterKey === UNINFORMED_CONGREGATION_FILTER
      ? UNINFORMED_CONGREGATION_LABEL
      : options?.congregationLabel?.trim() || filterKey;

  return {
    filteredMembers,
    isFiltered: true,
    scopeLabel,
  };
}

function slugifyForFilename(label: string): string {
  const normalized = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return normalized || 'congregacao';
}

export function buildMembersPdfDocument(
  members: MemberRecord[],
  families: FamilyRecord[],
  options?: MembersPdfReportOptions | Date,
): {
  doc: jsPDF;
  totalMembers: number;
  sortedMembers: MemberRecord[];
  scopeLabel: string;
} {
  const normalizedOptions: MembersPdfReportOptions =
    options instanceof Date ? { emittedAt: options } : (options ?? {});
  const emittedAt = normalizedOptions.emittedAt ?? new Date();

  const sortedAll = sortMembersAlphabetically(members);
  const { filteredMembers, isFiltered, scopeLabel } = resolveReportScope(
    sortedAll,
    normalizedOptions,
  );

  const familyById = new Map<string, FamilyRecord>();
  for (const family of families) {
    familyById.set(family.id, family);
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const emissionText = formatDateTimeBr(emittedAt.toISOString());

  // Cabeçalho institucional limpo para impressão A4
  doc.setFillColor(20, 20, 25);
  doc.rect(marginX, 12, contentWidth, 26, 'F');

  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.8);
  doc.line(marginX, 38, marginX + contentWidth, 38);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(
    'ASSEMBLEIA DE DEUS – MINISTÉRIO DE TAUBATÉ – SETOR ADNTS',
    marginX + 4,
    18.5,
  );

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(
    isFiltered
      ? 'RELATÓRIO DE MEMBROS POR CONGREGAÇÃO'
      : 'RELATÓRIO GERAL DE MEMBROS',
    marginX + 4,
    26,
  );

  doc.setTextColor(212, 212, 216);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Emitido em: ${emissionText}   |   Congregação: ${scopeLabel}   |   Total de membros: ${filteredMembers.length}`,
    marginX + 4,
    33.5,
  );

  if (filteredMembers.length === 0) {
    doc.setTextColor(60, 60, 70);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.text(
      'Nenhum membro ativo encontrado para os critérios selecionados no momento da emissão.',
      marginX,
      52,
    );
  } else {
    const rows = filteredMembers.map((member, index) => {
      const family = familyById.get(member.familyId) ?? null;
      const genderLabel = formatGenderLabel(
        resolveMemberGender(member, family),
      );
      return [
        String(index + 1),
        member.fullName.trim(),
        formatCongregationDisplay(member.congregation),
        formatDateBr(member.birthDate),
        member.phone?.trim() || 'Não informado',
        genderLabel,
        member.maritalStatus || 'Não informado',
      ];
    });

    autoTable(doc, {
      startY: 43,
      margin: { top: 18, right: marginX, bottom: 18, left: marginX },
      head: [
        [
          '#',
          'Nome completo',
          'Congregação',
          'Nascimento',
          'Telefone',
          'Sexo',
          'Estado civil',
        ],
      ],
      body: rows,
      theme: 'grid',
      showHead: 'everyPage',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
        textColor: [24, 24, 27],
        lineColor: [228, 228, 231],
        lineWidth: 0.2,
        valign: 'middle',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [24, 24, 30],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
        halign: 'left',
      },
      alternateRowStyles: {
        fillColor: [249, 249, 251],
      },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 46, fontStyle: 'bold' },
        2: { cellWidth: 39 },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 27 },
        5: { cellWidth: 18, halign: 'center' },
        6: { cellWidth: 21 },
      },
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 13, marginX + contentWidth, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(
      'ADNTS – Gestão da Igreja · Documento de uso interno da Secretaria',
      marginX,
      pageHeight - 8.5,
    );
    doc.text(
      `Página ${page} de ${totalPages}`,
      marginX + contentWidth,
      pageHeight - 8.5,
      { align: 'right' },
    );
  }

  return {
    doc,
    totalMembers: filteredMembers.length,
    sortedMembers: filteredMembers,
    scopeLabel,
  };
}

export function downloadMembersPdfReport(
  members: MemberRecord[],
  families: FamilyRecord[],
  options?: MembersPdfReportOptions,
): { totalMembers: number; fileName: string } {
  const now = options?.emittedAt ?? new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');

  const isFiltered =
    Boolean(options?.congregationFilter) &&
    options?.congregationFilter !== 'ALL';
  const fileName = isFiltered
    ? `relatorio-membros-${slugifyForFilename(options?.congregationLabel || 'congregacao')}-adnts-${yyyy}-${mm}-${dd}.pdf`
    : `relatorio-geral-membros-adnts-${yyyy}-${mm}-${dd}.pdf`;

  const { doc, totalMembers } = buildMembersPdfDocument(members, families, {
    ...options,
    emittedAt: now,
  });
  doc.save(fileName);

  return { totalMembers, fileName };
}
