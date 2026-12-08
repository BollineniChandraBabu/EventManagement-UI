import { Injectable, inject } from '@angular/core';
import { Observable, of, switchMap, throwError, timer } from 'rxjs';
import { map } from 'rxjs/operators';
import { ReportExportJob, ReportExportRequest } from '../models/api.models';
import { ApiService } from './api.service';

export type ExportOutcome =
  | { kind: 'downloaded'; fileName: string }
  | { kind: 'emailed'; delayed: boolean; message?: string };

const POLL_INTERVAL_MS = 2500;

/**
 * Runs a server-side report build. The browser never assembles the CSV itself: it starts the job,
 * polls it, and downloads the finished file. If the build passes the deadline the backend emails
 * the report instead and the caller shows a notice.
 */
@Injectable({ providedIn: 'root' })
export class ExportService {
  private readonly api = inject(ApiService);

  readonly deadlineMs = 30000;

  run(request: ReportExportRequest, fallbackFileName: string): Observable<ExportOutcome> {
    const startedAt = Date.now();
    return this.api
      .requestReportExport({ ...request, emailOnDelay: true })
      .pipe(switchMap((job) => this.poll(job, startedAt, fallbackFileName)));
  }

  private poll(job: ReportExportJob, startedAt: number, fallbackFileName: string): Observable<ExportOutcome> {
    if (job.status === 'READY') {
      return this.api.downloadReportExport(job.jobId).pipe(
        map((blob) => {
          const fileName = this.fileName(job.fileName, fallbackFileName);
          this.save(blob, fileName);
          return { kind: 'downloaded', fileName } as const;
        })
      );
    }

    if (job.status === 'EMAILED') {
      return of({ kind: 'emailed', delayed: false, message: job.message ?? undefined } as const);
    }

    if (job.status === 'FAILED') {
      return throwError(() => new Error(job.message || 'The report could not be generated.'));
    }

    if (Date.now() - startedAt >= this.deadlineMs) {
      return of({ kind: 'emailed', delayed: true, message: job.message ?? undefined } as const);
    }

    return timer(POLL_INTERVAL_MS).pipe(
      switchMap(() => this.api.reportExportStatus(job.jobId)),
      switchMap((next) => this.poll(next, startedAt, fallbackFileName))
    );
  }

  private fileName(serverName: string | null | undefined, fallback: string): string {
    const name = (serverName || fallback || 'report').split(/[\\/]/).pop() || 'report';
    return name.toLowerCase().endsWith('.csv') ? name : `${name}.csv`;
  }

  private save(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
