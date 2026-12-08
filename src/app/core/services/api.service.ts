import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { catchError, map, Observable, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AiWishRequest,
  AiWishResponse,
  ApiResponse,
  AppUser,
  DashboardChartResponse,
  DashboardStats,
  DirectoryUser,
  LoginLocationChartResponse,
  FestivalItem,
  BulkFestivalWishMappingPayload,
  BulkFestivalWishMappingResult,
  FestivalMappingStatus,
  FestivalWishMapping,
  FestivalWishMappingSummary,
  MailFlowStats,
  EmailStatus,
  EventTypeSeed,
  EventItem,
  PagedResponse,
  SaveEventPayload,
  SaveEventTypeSeedPayload,
  SaveFestivalWishMappingPayload,
  SaveUserPayload,
  SaveRelationshipSeedPayload,
  SchedulerItem,
  SchedulerTriggerResponse,
  RelationshipSeed,
  WishSettingsPayload,
  PollinationsBalanceResponse,
  MfaUpdateRequest,
  ConcurrentLoginUpdateRequest,
  UserStatusUpdateRequest,
  ProfilePictureUploadUrlRequest,
  ProfilePictureUploadUrlResponse,
  WishPreviewResponse,
  NotificationItem,
  SaveNotificationPayload,
  ViolatedUsersDashboardResponse,
  WishImage, CalendarResItem,
  AgentStatus,
  CopilotAnswer,
  DeliveryOpsRunResult,
  ReportExportJob,
  ReportExportRequest,
  ThemeStyle,
  ThemePreference
} from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  getDashboard(): Observable<DashboardStats> {
    return this.http.get<ApiResponse<DashboardStats>>(`${environment.apiUrl}/dashboard/mail`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  getIGDashboard(): Observable<DashboardStats> {
    return this.http.get<ApiResponse<DashboardStats>>(`${environment.apiUrl}/dashboard/insta`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  getMailChart(startDate: string, endDate: string): Observable<DashboardChartResponse> {
    return this.http.get<ApiResponse<DashboardChartResponse>>(`${environment.apiUrl}/dashboard/chart/mail`, {
      params: new HttpParams().set('startDate', startDate).set('endDate', endDate)
    }).pipe(map((response) => this.unwrap(response)));
  }

  getInstaChart(startDate: string, endDate: string): Observable<DashboardChartResponse> {
    return this.http.get<ApiResponse<DashboardChartResponse>>(`${environment.apiUrl}/dashboard/chart/insta`, {
      params: new HttpParams().set('startDate', startDate).set('endDate', endDate)
    }).pipe(map((response) => this.unwrap(response)));
  }

  getOtpMailDashboard(): Observable<MailFlowStats> {
    return this.http.get<ApiResponse<MailFlowStats>>(`${environment.apiUrl}/dashboard/mail/otp`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  getForgotPasswordMailDashboard(): Observable<MailFlowStats> {
    return this.http.get<ApiResponse<MailFlowStats>>(`${environment.apiUrl}/dashboard/mail/forgot-password`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  getOtpMailChart(startDate: string, endDate: string): Observable<DashboardChartResponse> {
    return this.http.get<ApiResponse<DashboardChartResponse>>(`${environment.apiUrl}/dashboard/chart/mail/otp`, {
      params: new HttpParams().set('startDate', startDate).set('endDate', endDate)
    }).pipe(map((response) => this.unwrap(response)));
  }

  getForgotPasswordMailChart(startDate: string, endDate: string): Observable<DashboardChartResponse> {
    return this.http.get<ApiResponse<DashboardChartResponse>>(`${environment.apiUrl}/dashboard/chart/mail/forgot-password`, {
      params: new HttpParams().set('startDate', startDate).set('endDate', endDate)
    }).pipe(map((response) => this.unwrap(response)));
  }

  getLoginLocationChart(startDate?: string, endDate?: string, userIds?: number[]): Observable<LoginLocationChartResponse> {
    let params = new HttpParams();
    if (startDate) params = params.set('startDate', startDate);
    if (endDate) params = params.set('endDate', endDate);
    if (userIds?.length) userIds.forEach((id) => (params = params.append('userIds', id)));

    return this.http.get<ApiResponse<LoginLocationChartResponse>>(`${environment.apiUrl}/dashboard/chart/login-locations`, { params })
      .pipe(map((response) => this.unwrap(response)));
  }


  /** Starts a server-side report build; the file never comes from the browser's data. */
  requestReportExport(payload: ReportExportRequest): Observable<ReportExportJob> {
    return this.http.post<ApiResponse<ReportExportJob> | ReportExportJob>(`${environment.apiUrl}/reports/export`, payload)
      .pipe(map((response) => this.unwrap(response)));
  }

  reportExportStatus(jobId: string): Observable<ReportExportJob> {
    return this.http.get<ApiResponse<ReportExportJob> | ReportExportJob>(`${environment.apiUrl}/reports/export/${jobId}`)
      .pipe(map((response) => this.unwrap(response)));
  }

  downloadReportExport(jobId: string): Observable<Blob> {
    return this.http.get(`${environment.apiUrl}/reports/export/${jobId}/download`, { responseType: 'blob' });
  }

  getViolatedUsersDashboard(
    startDate: string,
    endDate: string,
    page = 0,
    size = 50,
    includeIpInfo = true,
    searchKey = ''
  ): Observable<ViolatedUsersDashboardResponse> {
    const params = new HttpParams()
      .set('startDate', startDate)
      .set('endDate', endDate)
      .set('page', page)
      .set('size', size)
      .set('includeIpInfo', includeIpInfo)
      .set('searchKey', searchKey.trim());

    return this.http.get<ApiResponse<ViolatedUsersDashboardResponse>>(`${environment.apiUrl}/dashboard/violated-users`, { params })
      .pipe(map((response) => this.unwrap(response)));
  }

  users(
    page = 0,
    size = 10,
    searchKey = '',
    sortBy = 'createdAt',
    sortDir: 'asc' | 'desc' = 'desc',
    roles?: string[],
    genders?: string[],
    relationships?: string[],
    active?: boolean
  ): Observable<PagedResponse<AppUser>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (roles?.length) roles.forEach(r => params = params.append('roles', r));
    if (genders?.length) genders.forEach(g => params = params.append('genders', g));
    if (relationships?.length) relationships.forEach(rel => params = params.append('relationships', rel));
    if (active !== undefined && active !== null) params = params.set('active', active);

    return this.http.get<ApiResponse<PagedResponse<AppUser> | AppUser[]>>(`${environment.apiUrl}/users`, { params })
      .pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  /**
   * Public user directory for the circle search. Unlike {@link users}, this endpoint is available
   * to any signed-in user, not just admins.
   */
  directoryUsers(
    page = 0,
    size = 20,
    searchKey = '',
    sortBy = 'name',
    sortDir: 'asc' | 'desc' = 'asc'
  ): Observable<PagedResponse<DirectoryUser>> {
    const params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    return this.http.get<ApiResponse<PagedResponse<DirectoryUser> | DirectoryUser[]>>(
      `${environment.apiUrl}/users/directory`, { params }
    ).pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getUsersFilterValues(): Observable<{ roles?: string[]; genders?: string[]; active?: boolean[] }> {
    return this.http.get<ApiResponse<{ roles?: string[]; genders?: string[]; active?: boolean[] }>>(`${environment.apiUrl}/users/filter-values`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  saveUser(payload: SaveUserPayload) {
    return this.http.post(`${environment.apiUrl}/users`, this.normalizeUserPayload(payload));
  }

  updateUser(id: number, payload: SaveUserPayload) {
    return this.http.put(`${environment.apiUrl}/users`, this.normalizeUserPayload(payload, id));
  }

  userById(id: number): Observable<AppUser> {
    return this.http.get<ApiResponse<AppUser>>(`${environment.apiUrl}/users/${id}`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  deactivateUser(id: number, userStatusUpdateRequest: UserStatusUpdateRequest) {
    return this.http.patch(`${environment.apiUrl}/users/${id}/status`, userStatusUpdateRequest);
  }

  deactivateUsers(ids: number[]): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/users`, { params: this.idsParams(ids) });
  }

  wishImages(
    page = 0,
    size = 10,
    searchKey = '',
    eventType = '',
    userId?: number,
    active?: boolean,
    sortBy = 'id',
    sortDir: 'asc' | 'desc' = 'desc',
    eventTypes?: string[],
    userIds?: number[]
  ): Observable<PagedResponse<WishImage>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (eventType) params = params.set('eventType', eventType);
    if (userId !== undefined) params = params.set('userId', userId);
    if (active !== undefined) params = params.set('active', active);
    if (eventTypes?.length) eventTypes.forEach(et => params = params.append('eventTypes', et));
    if (userIds?.length) userIds.forEach(u => params = params.append('userIds', u));

    return this.http.get<ApiResponse<PagedResponse<WishImage> | WishImage[]>>(`${environment.apiUrl}/admin/wish-images`, { params })
      .pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getWishImagesFilterValues(): Observable<{ active?: boolean[] }> {
    return this.http.get<ApiResponse<{ active?: boolean[] }>>(`${environment.apiUrl}/admin/wish-images/filter-values`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  createWishImage(file: File, eventType: string, active: boolean, userId?: number): Observable<WishImage> {
    const formData = this.wishImageFormData(file, eventType, active, userId);
    return this.http.post<ApiResponse<WishImage>>(`${environment.apiUrl}/admin/wish-images`, formData)
      .pipe(map((response) => this.unwrap(response)));
  }

  updateWishImage(id: number, eventType?: string, active?: boolean, userId?: number, clearUser = false, file?: File): Observable<WishImage> {
    const formData = new FormData();
    if (eventType !== undefined) formData.append('eventType', eventType);
    if (active !== undefined) formData.append('active', String(active));
    if (userId !== undefined) formData.append('userId', String(userId));
    if (clearUser) formData.append('clearUser', 'true');
    if (file) formData.append('file', file);
    return this.http.put<ApiResponse<WishImage>>(`${environment.apiUrl}/admin/wish-images/${id}`, formData)
      .pipe(map((response) => this.unwrap(response)));
  }

  deleteWishImage(id: number): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/admin/wish-images/${id}`);
  }

  deleteWishImages(ids: number[]): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/admin/wish-images`, { params: this.idsParams(ids) });
  }

  relationshipSeeds(
    searchKey = '',
    page = 0,
    size = 1000,
    sortBy = 'displayName',
    sortDir: 'asc' | 'desc' = 'asc'
  ): Observable<RelationshipSeed[]> {
    return this.requestWithFallback((path) => this.http.get<ApiResponse<RelationshipSeed[] | PagedResponse<RelationshipSeed>>>(`${environment.apiUrl}${path}`, {
      params: this.pagedParams(page, size, searchKey, sortBy, sortDir)
    })).pipe(
      map((response) => this.unwrap(response)),
      map((payload) => this.normalizeCollection(payload))
    );
  }

  relationshipSeedsPaged(
    page = 0,
    size = 10,
    searchKey = '',
    sortBy = 'displayName',
    sortDir: 'asc' | 'desc' = 'asc',
    codes?: string[],
    active?: boolean
  ): Observable<PagedResponse<RelationshipSeed>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (codes?.length) codes.forEach((code) => (params = params.append('codes', code)));
    if (active !== undefined && active !== null) params = params.set('active', active);

    return this.requestWithFallback((path) => this.http.get<ApiResponse<PagedResponse<RelationshipSeed> | RelationshipSeed[]>>(`${environment.apiUrl}${path}`, {
      params
    })).pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getRelationshipSeedsFilterValues(): Observable<{ codes?: string[]; active?: boolean[] }> {
    return this.requestWithFallback((path) => this.http.get<ApiResponse<{ codes?: string[]; active?: boolean[] }>>(`${environment.apiUrl}${path}/filter-values`))
      .pipe(map((response) => this.unwrap(response)));
  }

  relationshipSeedById(id: number): Observable<RelationshipSeed> {
    return this.requestWithFallback((path) => this.http.get<ApiResponse<RelationshipSeed>>(`${environment.apiUrl}${path}/${id}`)).pipe(
      map((response) => this.unwrap(response))
    );
  }

  saveRelationshipSeed(payload: SaveRelationshipSeedPayload): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.post(`${environment.apiUrl}${path}`, this.normalizeEnumSeedPayload(payload)));
  }

  updateRelationshipSeed(code: string, payload: SaveRelationshipSeedPayload): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.put(`${environment.apiUrl}${path}/${encodeURIComponent(code)}`, this.normalizeEnumSeedPayload(payload)));
  }

  deleteRelationshipSeed(id: number): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.delete(`${environment.apiUrl}${path}/${id}`));
  }

  deleteRelationshipSeeds(ids: number[]): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.delete(`${environment.apiUrl}${path}`, { params: this.idsParams(ids) }));
  }

  eventTypeSeeds(
    searchKey = '',
    page = 0,
    size = 1000,
    sortBy = 'displayName',
    sortDir: 'asc' | 'desc' = 'asc'
  ): Observable<EventTypeSeed[]> {
    return this.requestWithFallback<ApiResponse<EventTypeSeed[] | PagedResponse<EventTypeSeed>>>((path) => this.http.get<ApiResponse<EventTypeSeed[] | PagedResponse<EventTypeSeed>>>(`${environment.apiUrl}${path}`, {
      params: this.pagedParams(page, size, searchKey, sortBy, sortDir)
    }), this.eventTypeSeedPaths).pipe(
      map((response) => this.unwrap(response)),
      map((payload) => this.normalizeCollection(payload))
    );
  }

  eventTypeSeedsPaged(
    page = 0, size = 10, searchKey = '', sortBy = 'displayName', sortDir: 'asc' | 'desc' = 'asc',
    codes?: string[], active?: boolean
  ): Observable<PagedResponse<EventTypeSeed>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (codes?.length) codes.forEach((code) => (params = params.append('codes', code)));
    if (active !== undefined && active !== null) params = params.set('active', active);

    return this.requestWithFallback<ApiResponse<PagedResponse<EventTypeSeed> | EventTypeSeed[]>>((path) => this.http.get<ApiResponse<PagedResponse<EventTypeSeed> | EventTypeSeed[]>>(`${environment.apiUrl}${path}`, {
      params
    }), this.eventTypeSeedPaths).pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getEventTypeSeedsFilterValues(): Observable<{ codes?: string[]; active?: boolean[] }> {
    return this.requestWithFallback<ApiResponse<{ codes?: string[]; active?: boolean[] }>>((path) => this.http.get<ApiResponse<{ codes?: string[]; active?: boolean[] }>>(`${environment.apiUrl}${path}/filter-values`), this.eventTypeSeedPaths)
      .pipe(map((response) => this.unwrap(response)));
  }

  eventTypeSeedById(id: number): Observable<EventTypeSeed> {
    return this.requestWithFallback<ApiResponse<EventTypeSeed>>((path) => this.http.get<ApiResponse<EventTypeSeed>>(`${environment.apiUrl}${path}/${id}`), this.eventTypeSeedPaths).pipe(
      map((response) => this.unwrap(response))
    );
  }

  saveEventTypeSeed(payload: SaveEventTypeSeedPayload): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.post(`${environment.apiUrl}${path}`, this.normalizeEnumSeedPayload(payload)), this.eventTypeSeedPaths);
  }

  updateEventTypeSeed(code: string, payload: SaveEventTypeSeedPayload): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.put(`${environment.apiUrl}${path}/${encodeURIComponent(code)}`, this.normalizeEnumSeedPayload(payload)), this.eventTypeSeedPaths);
  }

  deleteEventTypeSeed(id: number): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.delete(`${environment.apiUrl}${path}/${id}`), this.eventTypeSeedPaths);
  }

  deleteEventTypeSeeds(ids: number[]): Observable<unknown> {
    return this.requestWithFallback((path) => this.http.delete(`${environment.apiUrl}${path}`, { params: this.idsParams(ids) }), this.eventTypeSeedPaths);
  }

  events(
    page = 0,
    size = 10,
    searchKey = '',
    sortBy = 'eventDate',
    sortDir: 'asc' | 'desc' = 'desc',
    eventTypes?: string[],
    userIds?: number[],
    active?: boolean
  ): Observable<PagedResponse<EventItem>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (eventTypes?.length) eventTypes.forEach(et => params = params.append('eventTypes', et));
    if (userIds?.length) userIds.forEach(u => params = params.append('userIds', u));
    if (active !== undefined && active !== null) params = params.set('active', active);

    return this.http.get<ApiResponse<PagedResponse<EventItem> | EventItem[]>>(`${environment.apiUrl}/events`, { params })
      .pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getEventsFilterValues(): Observable<{ active?: boolean[] }> {
    return this.http.get<ApiResponse<{ active?: boolean[] }>>(`${environment.apiUrl}/events/filter-values`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  saveEvent(payload: SaveEventPayload) {
    return this.http.post(`${environment.apiUrl}/events`, payload);
  }

  /** Creates an event and, when given, uploads its greeting image in the same request. */
  saveEventWithImage(payload: SaveEventPayload, image?: File): Observable<EventItem> {
    return this.http.post<ApiResponse<EventItem>>(
      `${environment.apiUrl}/events/with-image`,
      this.eventFormData(payload, image)
    ).pipe(map((response) => this.unwrap(response)));
  }

  eventById(id: number): Observable<EventItem> {
    return this.http.get<ApiResponse<EventItem>>(`${environment.apiUrl}/events/${id}`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  updateEvent(id: number, payload: SaveEventPayload): Observable<unknown> {
    return this.http.put(`${environment.apiUrl}/events/${id}`, payload);
  }

  /** Updates an event and replaces its greeting image when one is given. */
  updateEventWithImage(id: number, payload: SaveEventPayload, image?: File): Observable<EventItem> {
    return this.http.put<ApiResponse<EventItem>>(
      `${environment.apiUrl}/events/${id}/with-image`,
      this.eventFormData(payload, image)
    ).pipe(map((response) => this.unwrap(response)));
  }

  deleteEvent(id: number): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/events/${id}`);
  }

  deleteEvents(ids: number[]): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/events`, { params: this.idsParams(ids) });
  }

  festivals(
    month?: number,
    page = 0,
    size = 200,
    searchKey = '',
    sortBy = 'eventDate',
    sortDir: 'asc' | 'desc' = 'asc'
  ): Observable<FestivalItem[]> {
    if (month) {
      const params = this.pagedParams(page, size, searchKey, sortBy, sortDir).set('month', month);
      return this.http.get<ApiResponse<FestivalItem[] | PagedResponse<FestivalItem>>>(`${environment.apiUrl}/festivals`, { params }).pipe(
        map((response) => this.unwrap(response)),
        map((payload) => this.normalizeCollection(payload))
      );
    }

    // /api/festivals requires a month, so a full list comes from the special-events seed endpoint.
    return this.allSpecialEvents(size);
  }

  /** Full list of special events across every month (used to populate festival pickers). */
  allSpecialEvents(size = 500): Observable<FestivalItem[]> {
    let params = new HttpParams().set('page', 0).set('size', size).set('searchKey', '');
    for (let month = 1; month <= 12; month += 1) {
      params = params.append('months', month);
    }
    params = params.set('sortBy', 'eventDate').set('sortDir', 'asc');

    return this.http.get<PagedResponse<FestivalItem>>(`${environment.apiUrl}/seed/special-events`, { params }).pipe(
      map((response) => this.normalizeCollection<FestivalItem>(response))
    );
  }

  festivalWishMappings(
    page = 0,
    size = 200,
    searchKey = '',
    sortBy = 'id',
    sortDir: 'asc' | 'desc' = 'desc'
  ): Observable<FestivalWishMapping[]> {
    return this.festivalWishMappingsPaged(page, size, searchKey, sortBy, sortDir).pipe(
      map((response) => response.content)
    );
  }

  festivalWishMappingsPaged(
    page = 0,
    size = 10,
    searchKey = '',
    sortBy = 'id',
    sortDir: 'asc' | 'desc' = 'desc',
    status: FestivalMappingStatus = 'ALL',
    specialEventIds?: number[],
    userIds?: number[],
    statuses?: string[]
  ): Observable<PagedResponse<FestivalWishMapping>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (status) params = params.set('status', status);
    if (specialEventIds?.length) specialEventIds.forEach(id => params = params.append('specialEventIds', id));
    if (userIds?.length) userIds.forEach(id => params = params.append('userIds', id));
    if (statuses?.length) statuses.forEach(s => params = params.append('statuses', s));

    return this.http.get<ApiResponse<FestivalWishMapping[] | PagedResponse<FestivalWishMapping>>>(`${environment.apiUrl}/festival-wish-mappings`, { params })
      .pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getFestivalWishMappingsFilterValues(): Observable<{ statuses?: string[] }> {
    return this.http.get<ApiResponse<{ statuses?: string[] }>>(`${environment.apiUrl}/festival-wish-mappings/filter-values`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  /** The signed-in user's own active festival wish mappings (any authenticated user). */
  myFestivalWishMappings(
    page = 0,
    size = 500,
    searchKey = '',
    sortBy = 'id',
    sortDir: 'asc' | 'desc' = 'desc'
  ): Observable<PagedResponse<FestivalWishMapping>> {
    const params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    return this.http.get<ApiResponse<FestivalWishMapping[] | PagedResponse<FestivalWishMapping>>>(`${environment.apiUrl}/festival-wish-mappings/me`, { params })
      .pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  saveFestivalWishMappingWithImage(
    specialEventId: number,
    userId: number,
    active: boolean,
    customMessage?: string,
    image?: File,
    wishesUrl?: string
  ): Observable<FestivalWishMapping> {
    const formData = new FormData();
    formData.append('specialEventId', String(specialEventId));
    formData.append('userId', String(userId));
    formData.append('active', String(active));
    if (customMessage !== undefined && customMessage !== null) {
      formData.append('customMessage', customMessage);
    }
    if (wishesUrl !== undefined && wishesUrl !== null) {
      formData.append('wishesUrl', wishesUrl);
    }
    if (image) {
      formData.append('image', image);
    }

    return this.http.post<ApiResponse<FestivalWishMapping>>(`${environment.apiUrl}/festival-wish-mappings/with-image`, formData).pipe(
      map((response) => this.unwrap(response))
    );
  }

  /** Maps one festival to many users at once; existing mappings are updated. */
  saveFestivalWishMappingsBulk(payload: BulkFestivalWishMappingPayload): Observable<BulkFestivalWishMappingResult> {
    return this.http.post<ApiResponse<BulkFestivalWishMappingResult>>(`${environment.apiUrl}/festival-wish-mappings/bulk`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  festivalWishMappingSummary(): Observable<FestivalWishMappingSummary> {
    return this.http.get<ApiResponse<FestivalWishMappingSummary>>(`${environment.apiUrl}/festival-wish-mappings/summary`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  saveFestivalWishMapping(payload: SaveFestivalWishMappingPayload): Observable<FestivalWishMapping> {
    return this.http.post<ApiResponse<FestivalWishMapping>>(`${environment.apiUrl}/festival-wish-mappings`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  deleteFestivalWishMapping(id: number): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/festival-wish-mappings/${id}`);
  }

  deleteFestivalWishMappings(ids: number[]): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/festival-wish-mappings`, { params: this.idsParams(ids) });
  }

  agentStatus(): Observable<AgentStatus> {
    return this.http.get<AgentStatus>(`${environment.apiUrl}/agent/status`);
  }

  askAdminCopilot(question: string): Observable<CopilotAnswer> {
    return this.http.post<CopilotAnswer>(`${environment.apiUrl}/agent/admin/ask`, { question });
  }

  runDeliveryOpsAgent(): Observable<DeliveryOpsRunResult> {
    return this.http.post<DeliveryOpsRunResult>(`${environment.apiUrl}/agent/delivery-ops/run`, {});
  }

  aiWish(payload: AiWishRequest): Observable<AiWishResponse> {
    return this.http.post<AiWishResponse>(`${environment.apiUrl}/ai/generate-wish`, payload);
  }

  /** Fetches one email's image on demand (the list endpoints no longer include image data). */
  emailImage(id: number): Observable<Blob> {
    return this.http.get(`${environment.apiUrl}/emails/status/${id}/image`, { responseType: 'blob' });
  }

  /**
   * Every email-status screen goes through the generic endpoint with an `emailTypes` scope.
   * The type-specific paths ignore the other filters, which used to let a status filter pull in
   * unrelated emails.
   */
  emailStatuses(
    page = 0,
    size = 10,
    searchKey = '',
    emailType = '',
    sortBy = 'id',
    sortDir: 'asc' | 'desc' = 'desc',
    statuses?: string[],
    recipients?: string[]
  ): Observable<PagedResponse<EmailStatus>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (emailType) params = params.append('emailTypes', emailType);
    if (statuses?.length) statuses.forEach((status) => (params = params.append('statuses', status)));
    if (recipients?.length) recipients.forEach((email) => (params = params.append('recipients', email)));

    return this.http.get<ApiResponse<PagedResponse<EmailStatus> | EmailStatus[]>>(`${environment.apiUrl}/emails/status`, { params })
      .pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getEmailStatusesFilterValues(emailType = ''): Observable<{ statuses?: string[]; emailTypes?: string[]; recipients?: string[] }> {
    let params = new HttpParams();
    if (emailType) params = params.set('emailTypes', emailType);
    return this.http.get<ApiResponse<{ statuses?: string[]; emailTypes?: string[]; recipients?: string[] }>>(`${environment.apiUrl}/email/filter-values`, { params }).pipe(
      map((response) => this.unwrap(response))
    );
  }

  deleteEmail(id: number): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/emails/status/${id}`);
  }

  deleteEmails(ids: number[]): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/emails/status`, { params: this.idsParams(ids) });
  }

  sendTestEmail(html: string) {
    return this.http.post(`${environment.apiUrl}/emails/test`, { html });
  }

  updateWishSettings(payload: WishSettingsPayload) {
    return this.http.patch(`${environment.apiUrl}/users/me/wish-settings`, payload);
  }

  /** Turns the one-time-code requirement on or off for the signed-in account. */
  updateMyMfa(payload: MfaUpdateRequest): Observable<AppUser> {
    return this.http.patch<ApiResponse<AppUser>>(`${environment.apiUrl}/users/me/mfa`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  /** Turns the single-session requirement on or off for the signed-in account. */
  updateMyConcurrentLogin(payload: ConcurrentLoginUpdateRequest): Observable<AppUser> {
    return this.http.patch<ApiResponse<AppUser>>(`${environment.apiUrl}/users/me/concurrent-login`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  /** Admin (or the user themselves) changes another account's single-session setting. */
  updateUserConcurrentLogin(id: number, payload: ConcurrentLoginUpdateRequest): Observable<AppUser> {
    return this.http.patch<ApiResponse<AppUser>>(`${environment.apiUrl}/users/${id}/concurrent-login`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  getMyWishPreview(): Observable<WishPreviewResponse> {
    return this.http.get<ApiResponse<WishPreviewResponse> | WishPreviewResponse>(
      `${environment.apiUrl}/users/me/wish-preview`
    ).pipe(
      map((response) => this.normalizeWishPreview(this.unwrap(response)))
    );
  }

  getProfilePictureUploadUrl(payload: ProfilePictureUploadUrlRequest): Observable<ProfilePictureUploadUrlResponse> {
    return this.http.post<ApiResponse<ProfilePictureUploadUrlResponse>>(`${environment.apiUrl}/users/me/profile-picture/presigned-url`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  uploadMyProfilePicture(file: File): Observable<AppUser> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<ApiResponse<AppUser>>(`${environment.apiUrl}/users/me/profile-picture`, formData).pipe(
      map((response) => this.unwrap(response))
    );
  }

  removeMyProfilePicture(): Observable<AppUser> {
    return this.http.delete<ApiResponse<AppUser>>(`${environment.apiUrl}/users/me/profile-picture`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  listThemes(): Observable<ThemeStyle[]> {
    return this.http.get<ApiResponse<ThemeStyle[]>>(`${environment.apiUrl}/themes`).pipe(
      map((response) => this.unwrap(response)),
      map((payload) => this.normalizeCollection(payload))
    );
  }

  getMyTheme(): Observable<ThemePreference> {
    return this.http.get<ApiResponse<ThemePreference>>(`${environment.apiUrl}/themes/me`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  saveMyTheme(theme: string): Observable<ThemePreference> {
    return this.http.put<ApiResponse<ThemePreference>>(`${environment.apiUrl}/themes/me`, { theme }).pipe(
      map((response) => this.unwrap(response))
    );
  }

  getPollinationsBalance(): Observable<number> {
    return this.http.get<ApiResponse<PollinationsBalanceResponse>>(`${environment.apiUrl}/ai/pollinations/balance`).pipe(
      map((response) => this.unwrap(response).balance)
    );
  }


  notifications(): Observable<NotificationItem[]> {
    return this.notificationsPaged(0, 100, '', 'createdAt', 'desc').pipe(
      map((response) => response.content)
    );
  }

  notificationsPaged(
    page = 0,
    size = 10,
    searchKey = '',
    sortBy = 'createdAt',
    sortDir: 'asc' | 'desc' = 'desc',
    published?: boolean
  ): Observable<PagedResponse<NotificationItem>> {
    let params = this.pagedParams(page, size, searchKey, sortBy, sortDir);
    if (published !== undefined && published !== null) params = params.set('published', published);

    return this.http.get<ApiResponse<PagedResponse<NotificationItem> | NotificationItem[]>>(`${environment.apiUrl}/notifications`, {
      params
    }).pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  getNotificationsFilterValues(): Observable<{ published?: boolean[] }> {
    return this.http.get<ApiResponse<{ published?: boolean[] }>>(`${environment.apiUrl}/notifications/filter-values`).pipe(
      map((response) => this.unwrap(response))
    );
  }


  notificationById(id: number): Observable<NotificationItem> {
    return this.http.get<ApiResponse<NotificationItem>>(`${environment.apiUrl}/notifications/${id}`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  createNotification(payload: SaveNotificationPayload): Observable<NotificationItem> {
    return this.http.post<ApiResponse<NotificationItem>>(`${environment.apiUrl}/notifications`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  updateNotification(id: number, payload: SaveNotificationPayload): Observable<NotificationItem> {
    return this.http.put<ApiResponse<NotificationItem>>(`${environment.apiUrl}/notifications/${id}`, payload).pipe(
      map((response) => this.unwrap(response))
    );
  }

  deleteNotification(id: number): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/notifications/${id}`);
  }

  deleteNotifications(ids: number[]): Observable<unknown> {
    return this.http.delete(`${environment.apiUrl}/notifications`, { params: this.idsParams(ids) });
  }

  publishNotification(id: number): Observable<NotificationItem> {
    return this.http.post<ApiResponse<NotificationItem>>(`${environment.apiUrl}/notifications/${id}/publish`, {}).pipe(
      map((response) => this.unwrap(response))
    );
  }

  unpublishNotification(id: number): Observable<NotificationItem> {
    return this.http.post<ApiResponse<NotificationItem>>(`${environment.apiUrl}/notifications/${id}/unpublish`, {}).pipe(
      map((response) => this.unwrap(response))
    );
  }

  latestPublishedNotification(): Observable<NotificationItem | null> {
    return this.http.get<ApiResponse<NotificationItem | null>>(`${environment.apiUrl}/notifications/published`).pipe(
      map((response) => this.unwrap(response))
    );
  }

  schedulers(
    page = 0,
    size = 10,
    searchKey = '',
    sortBy = 'name',
    sortDir: 'asc' | 'desc' = 'asc'
  ): Observable<PagedResponse<SchedulerItem>> {
    return this.http.get<ApiResponse<PagedResponse<SchedulerItem> | SchedulerItem[]>>(`${environment.apiUrl}/schedulers`, {
      params: this.pagedParams(page, size, searchKey, sortBy, sortDir)
    }).pipe(map((response) => this.normalizePaged(this.unwrap(response), page, size)));
  }

  triggerScheduler(jobName: string): Observable<SchedulerTriggerResponse> {
    return this.http.post<ApiResponse<SchedulerTriggerResponse>>(`${environment.apiUrl}/schedulers/${encodeURIComponent(jobName)}/trigger`, {}).pipe(
      map((response) => this.unwrap(response))
    );
  }

  /** Repeated `ids` params, as the batch-delete endpoints accept. */
  private idsParams(ids: number[]): HttpParams {
    let params = new HttpParams();
    (ids ?? []).forEach((id) => (params = params.append('ids', id)));
    return params;
  }

  /** The multipart body used by the event create/update "with-image" endpoints. */
  private eventFormData(payload: SaveEventPayload, image?: File): FormData {
    const formData = new FormData();
    formData.append('eventType', payload.eventType ?? '');
    if (payload.eventDate) {
      formData.append('eventDate', payload.eventDate);
    }
    formData.append('recurring', String(payload.recurring));
    formData.append('userId', String(payload.userId));
    if (payload.wishesUrl !== undefined && payload.wishesUrl !== null) {
      formData.append('wishesUrl', payload.wishesUrl);
    }
    if (image) {
      formData.append('image', image);
    }
    return formData;
  }

  private pagedParams(
    page: number,
    size: number,
    searchKey: string,
    sortBy?: string,
    sortDir?: 'asc' | 'desc'
  ): HttpParams {
    let params = new HttpParams()
      .set('page', page)
      .set('size', size)
      .set('searchKey', searchKey ?? '');

    if (sortBy) {
      params = params.set('sortBy', sortBy);
    }

    if (sortDir) {
      params = params.set('sortDir', sortDir);
    }

    return params;
  }

  private normalizePaged<T>(payload: PagedResponse<T> | T[], page: number, size: number): PagedResponse<T> {
    if (Array.isArray(payload)) {
      return {
        content: payload,
        page,
        size,
        totalElements: payload.length,
        totalPages: payload.length ? 1 : 0,
        hasNext: false,
        hasPrevious: false
      };
    }

    return {
      content: payload.content ?? [],
      page: payload.page ?? page,
      size: payload.size ?? size,
      totalElements: payload.totalElements ?? (payload.content?.length ?? 0),
      totalPages: payload.totalPages ?? 0,
      hasNext: payload.hasNext ?? ((payload.page ?? page) + 1 < (payload.totalPages ?? 0)),
      hasPrevious: payload.hasPrevious ?? ((payload.page ?? page) > 0)
    };
  }

  private normalizeCollection<T>(payload: T[] | PagedResponse<T> | unknown): T[] {
    if (Array.isArray(payload)) {
      return payload;
    }

    if (payload && typeof payload === 'object' && 'content' in payload && Array.isArray(payload.content)) {
      return payload.content as T[];
    }

    return [];
  }

  private normalizeUserPayload(payload: SaveUserPayload, id?: number): Record<string, unknown> {
    return {
      ...payload,
      ...(id ? { id, userId: id } : {}),
      dob: payload.dob ?? '',
      dateOfBirth: payload.dob ?? '',
      relationShip: payload.relationShip ?? '',
      relationship: payload.relationShip ?? '',
      isBirthdayEnabled: payload.isBirthdayEnabled ?? false,
      isGoodMorningEnabled: payload.isGoodMorningEnabled ?? false,
      isGoodNightEnabled: payload.isGoodNightEnabled ?? false
    };
  }

  private wishImageFormData(file: File, eventType: string, active: boolean, userId?: number): FormData {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('eventType', eventType);
    formData.append('active', String(active));
    if (userId !== undefined) formData.append('userId', String(userId));
    return formData;
  }

  private normalizeEnumSeedPayload(payload: SaveRelationshipSeedPayload | SaveEventTypeSeedPayload): Record<string, unknown> {
    const normalizedName = (payload.name ?? '').trim();
    const normalizedCode = normalizedName.replace(/\s+/g, '_').toUpperCase();

    return {
      code: normalizedCode,
      displayName: normalizedName,
      active: true
    };
  }

  private unwrap<T>(response: ApiResponse<T>): T {
    if (typeof response === 'object' && response !== null && 'data' in response) {
      return response.data;
    }

    if (
      typeof response === 'object' &&
      response !== null &&
      'content' in response &&
      !('totalElements' in response) &&
      !('totalPages' in response) &&
      !('page' in response) &&
      !('size' in response)
    ) {
      return response.content as T;
    }

    return response as T;
  }

  private normalizeWishPreview(payload: Partial<WishPreviewResponse> | null | undefined): WishPreviewResponse {
    if (!payload || typeof payload !== 'object') {
      return { showMessage: false };
    }

    return {
      showMessage: !!payload.showMessage,
      wishType: payload.wishType ?? null,
      subject: payload.subject ?? null,
      htmlMessage: payload.htmlMessage ?? null,
      imageData: payload.imageData ?? null
    };
  }

  private requestWithFallback<T>(
    requestFactory: (path: string) => Observable<T>,
    paths: readonly [string, string] = this.relationshipSeedPaths
  ): Observable<T> {
    const [primaryPath, fallbackPath] = paths;

    return requestFactory(primaryPath).pipe(
      catchError((primaryError) => requestFactory(fallbackPath).pipe(
        catchError(() => throwError(() => primaryError))
      ))
    );
  }

  calendar(
      month?: number,
      year?: number
  ): Observable<CalendarResItem[]> {
    let params = new HttpParams();
    if (month) {
      params = params.set('month', month);
    }
    if (year) {
      params = params.set('year', year);
    }

    return this.http.get<ApiResponse<CalendarResItem[]>>(`${environment.apiUrl}/calendar`, { params }).pipe(
        map((response) => this.unwrap(response)),
        map((payload) => this.normalizeCollection(payload))
    );
  }

  private readonly relationshipSeedPaths = ['/seed/relationships', '/relation-seeds'] as const;
  private readonly eventTypeSeedPaths = ['/seed/event-types', '/event-types-seeds'] as const;


}
