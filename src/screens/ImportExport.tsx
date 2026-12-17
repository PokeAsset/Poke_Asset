import React, { useState } from 'react';
import { Platform, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, radius, themed } from '../theme';
import { Btn, Body, PageHead, Panel, Screen, notify } from '../ui';
import { useStore } from '../store';
import { matchCards } from '../api';
import { ownedToCsv, rowsFromCsv, CSV_HEADER } from '../csv';
import { Condition, GradeCompany } from '../types';
import { track } from '../analytics';
import { buildReportHtml, openReport } from '../report';

const CONDITIONS = ['Mint', 'Near Mint', 'Lightly Played', 'Moderately Played', 'Heavily Played', 'Damaged'];
const MAX_ROWS = 100;

async function saveFile(name: string, text: string) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } else {
    await Share.share({ message: text, title: name });
  }
}

/** Export the collection as a spreadsheet file, or import cards from a pasted/uploaded CSV. */
export default function ImportExport() {
  const { owned, addOwned, sealed } = useStore();
  const [owner, setOwner] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [report, setReport] = useState<{ added: number; missed: string[] } | null>(null);

  const pickFile = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.txt,text/csv,text/plain';
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return;
      if (f.size > 1_000_000) return notify('File too large', 'Please use a file under 1 MB.');
      const r = new FileReader();
      r.onload = () => setText(String(r.result ?? ''));
      r.readAsText(f);
    };
    input.click();
  };

  const run = async () => {
    const { rows, error } = rowsFromCsv(text);
    if (error) return notify('Cannot import', error);
    if (rows.length === 0) return notify('Nothing to import', 'No card rows were found.');
    const list = rows.slice(0, MAX_ROWS);
    setBusy(true);
    setReport(null);
    let added = 0;
    const missed: string[] = rows.slice(MAX_ROWS).map((r) => `${r.name} (over the ${MAX_ROWS}-row limit, import again)`);
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      setProgress(`Matching ${i + 1} of ${list.length}: ${r.name}`);
      try {
        const found = await matchCards(r.name, r.number, r.set);
        const card = found[0];
        if (!card) {
          missed.push(`${r.name}${r.set ? ` · ${r.set}` : ''}${r.number ? ` #${r.number}` : ''}`);
          continue;
        }
        const cond = CONDITIONS.find((c) => c.toLowerCase() === (r.condition ?? '').toLowerCase()) as Condition | undefined;
        const parts = (r.grade ?? '').split(/\s+/);
        const company = ['PSA', 'CGC', 'BGS', 'SGC'].find((c) => c === parts[0]?.toUpperCase()) as GradeCompany | undefined;
        addOwned({
          card,
          qty: r.qty,
          cost: r.cost,
          graded: r.graded,
          company: r.graded ? company ?? 'PSA' : undefined,
          grade: r.graded ? (company ? parts.slice(1).join(' ') : r.grade) || undefined : undefined,
          condition: r.graded ? undefined : cond,
          boughtOn: r.boughtOn,
          notes: r.notes,
        } as any);
        added++;
      } catch {
        missed.push(r.name);
      }
    }
    setBusy(false);
    setProgress('');
    setReport({ added, missed });
    track('import_csv', String(added));
  };

  return (
    <Screen>
      <PageHead eyebrow="Your data" title="Import & export" text="Your collection is yours. Download it as a spreadsheet, or bring cards in from another app." />
      <Panel style={{ gap: 12 }}>
        <Text style={s.h}>Export</Text>
        <Body>Downloads every card you own ({owned.length} entries) as a CSV file that opens in Excel, Numbers or Google Sheets.</Body>
        <Btn
          kind="gold"
          icon="download-outline"
          label={Platform.OS === 'web' ? 'Download my collection (CSV)' : 'Share my collection (CSV)'}
          disabled={owned.length === 0}
          onPress={() => {
            saveFile('pokeasset-collection.csv', ownedToCsv(owned)).catch(() => {});
            track('export_csv');
          }}
        />
      </Panel>
      <Panel style={{ gap: 12 }}>
        <Text style={s.h}>Value report (PDF)</Text>
        <Body>
          A printable list of every card and sealed product with its estimated value, the price date and where the price came from. Useful for an insurer or your own records. It opens a print page: choose “Save as PDF”.
        </Body>
        <TextInput
          style={[s.box, { minHeight: 0 }]}
          value={owner}
          onChangeText={setOwner}
          placeholder="Your name (optional)"
          placeholderTextColor={colors.muted}
        />
        <Btn
          icon="document-text-outline"
          label="Make my value report"
          disabled={owned.length === 0 && sealed.length === 0}
          onPress={() => {
            const ok = openReport(buildReportHtml({ owned, sealed, owner: owner.trim() || undefined }));
            if (!ok) notify('Reports open in a web browser', 'Open PokéAsset on the web to print or save this report.');
            else track('value_report');
          }}
        />
        <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
          Values are estimates from market prices and the numbers you typed, not an appraisal. If a new tab does not open, allow pop-ups for this site; the report then downloads instead.
        </Text>
      </Panel>
      <Panel style={{ gap: 12 }}>
        <Text style={s.h}>Import</Text>
        <Body>
          First row = column names. Needed: name. Optional: {CSV_HEADER.slice(1).join(', ')}. Tab, comma or semicolon separated. Each card is matched against the catalog (up to {MAX_ROWS} per import); anything that cannot be matched is listed so you can add it by hand.
        </Body>
        {Platform.OS === 'web' ? <Btn icon="document-outline" label="Choose a CSV file" onPress={pickFile} /> : null}
        <TextInput
          style={s.box}
          value={text}
          onChangeText={setText}
          multiline
          placeholder={'name,set,number,quantity,cost_each\nCharizard ex,Obsidian Flames,125,1,32.50'}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Btn kind="gold" icon="cloud-upload-outline" label={busy ? 'Importing…' : 'Import cards'} disabled={busy || !text.trim()} onPress={run} />
        {progress ? <Text style={{ color: colors.muted }}>{progress}</Text> : null}
        {report ? (
          <View style={{ gap: 6 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Added {report.added} card{report.added === 1 ? '' : 's'}.</Text>
            {report.missed.length ? (
              <>
                <Text style={{ color: colors.muted }}>Could not match {report.missed.length}:</Text>
                {report.missed.slice(0, 40).map((m, i) => (
                  <Text key={i} style={{ color: colors.muted, fontSize: 13 }}>• {m}</Text>
                ))}
              </>
            ) : null}
          </View>
        ) : null}
      </Panel>
    </Screen>
  );
}

const s = themed(() =>
  StyleSheet.create({
    h: { color: colors.text, fontSize: 18, fontWeight: '800' },
    box: {
      minHeight: 140,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 12,
      color: colors.text,
      textAlignVertical: 'top',
      fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    },
  }),
);
