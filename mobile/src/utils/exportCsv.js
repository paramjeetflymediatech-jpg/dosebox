import { Platform } from 'react-native';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { AlertService } from '../services/AlertService';

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Converts an array of flat objects into UTF-8 CSV and saves/previews it on iOS/Android.
 */
export async function exportRowsToCsvMobile(rows, filePrefix = 'dosebox_export') {
  if (!Array.isArray(rows) || rows.length === 0) {
    AlertService.show({
      type: 'warning',
      title: 'Nothing to Export',
      message: 'No matching records are available for the selected filters.',
    });
    return;
  }

  try {
    const headers = Object.keys(rows[0]);
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(',')),
    ];
    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const dateStamp = new Date().toISOString().split('T')[0];
    const fileName = `${filePrefix}_${dateStamp}.csv`;

    const { dirs } = ReactNativeBlobUtil.fs;
    const path = `${Platform.OS === 'ios' ? dirs.DocumentDir : dirs.DownloadDir || dirs.DocumentDir}/${fileName}`;
    await ReactNativeBlobUtil.fs.writeFile(path, csvContent, 'utf8');

    if (Platform.OS === 'ios') {
      ReactNativeBlobUtil.ios.previewDocument(path);
    } else {
      try {
        await ReactNativeBlobUtil.android.actionViewIntent(path, 'text/csv');
      } catch {
        AlertService.show({
          type: 'success',
          title: 'CSV Saved',
          message: `Saved ${fileName} to Downloads.`,
        });
      }
    }
  } catch (err) {
    console.log('Mobile CSV export failed:', err);
    AlertService.show({
      type: 'error',
      title: 'Export Failed',
      message: 'Could not generate CSV file.',
    });
  }
}
