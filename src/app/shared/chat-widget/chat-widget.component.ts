import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  ViewChild,
  inject,
  NgZone,
  ChangeDetectorRef,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl, SafeHtml } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, filter } from 'rxjs';
import {
  ChatConversation,
  ChatDeleteEvent,
  ChatEditEvent,
  ChatMessage,
  ChatMessageReaction,
  ChatPresenceEvent,
  ChatSeenOrTypingEvent,
  ChatUser,
} from '../../core/models/chat.models';
import { ChatService } from '../../core/services/chat.service';
import { CircleService } from '../../core/services/circle.service';
import { ConfirmDialogService } from '../../core/services/confirm-dialog.service';
import { ToastService } from '../../core/services/toast.service';
import { BulkSelection } from '../bulk-selection';
import { apiErrorMessage } from '../../core/utils/api-error';
import {
  canMessage,
  filterCircleConversations,
  filterCircleUsers,
  isInCircle,
  messageLockReason,
} from '../../core/utils/circle-chat';
import { MAX_ATTACHMENT_BYTES, MediaPreviewKind, formatBytes, previewKindFor } from '../../core/utils/media';

interface ChatTimelineEntry {
  kind: 'day' | 'message';
  dayKey?: string;
  dayLabel?: string;
  message?: ChatMessage;
}

const SCROLL_THRESHOLD = 120;
/** Icons for attachments that have no inline preview. */
const ATTACHMENT_ICONS: Record<string, string> = {
  video: 'fa-file-video',
  audio: 'fa-file-audio',
  pdf: 'fa-file-pdf',
  other: 'fa-file'
};

@Component({
  selector: 'app-chat-widget',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './chat-widget.component.html',
  styleUrl: './chat-widget.component.css',
})
export class ChatWidgetComponent {
  private readonly chat = inject(ChatService);
  private readonly circles = inject(CircleService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmDialog = inject(ConfirmDialogService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly ngZone = inject(NgZone);
  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild('messageScroller') messageScroller?: ElementRef<HTMLDivElement>;
  @ViewChild('attachmentInput') attachmentInput?: ElementRef<HTMLInputElement>;

  // ── State ─────────────────────────────────────────────────────────────────
  isOpen = false;
  isLoading = false;
  isSending = false;
  composer = '';
  currentUserId: number | null = null;

  // FIX: separate hover (desktop) and active (tap/touch) IDs
  hoveredMessageId: number | null = null;
  activeMessageId: number | null = null;

  swipeMessageId: number | null = null;
  swipeTranslateX = 0;

  editingMessageId: number | null = null;
  editDraft = '';
  selectedAttachment: File | null = null;
  typingUserId: number | null = null;
  replyingToMessage: ChatMessage | null = null;

  readonly quickReactions = ['❤️', '😂', '😮', '😢', '😡', '👍'];
  messageReactions: Record<number, ChatMessageReaction[]> = {};

  // Inline image attachment cache
  inlineImageUrls = new Map<number, SafeResourceUrl>();

  // Attachment preview
  attachmentPreviewUrl: string | null = null;
  attachmentPreviewSafeUrl: SafeResourceUrl | null = null;
  attachmentPreviewType: MediaPreviewKind = null;
  attachmentPreviewName = '';
  attachmentPreviewLoading = false;
  attachmentPreviewOpen = false;
  highlightedMessageId: number | null = null;

  // In-Thread Search (WhatsApp/Teams feature)
  threadSearchOpen = false;
  threadSearchQuery = '';

  // Starred / Pinned messages (WhatsApp/Teams feature)
  starredMessageIds = new Set<number>();
  showStarredOnly = false;

  // Multi-select delete (uses the batch endpoint the backend exposes)
  readonly selection = new BulkSelection();
  selectMode = false;
  bulkDeleting = false;

  // Emoji Picker (WhatsApp/Instagram feature)
  showEmojiPicker = false;
  readonly emojiCategories = [
    { name: 'Frequently Used', emojis: ['👍', '❤️', '😂', '🔥', '🎉', '😊', '🙏', '😍', '👏', '✨'] },
    { name: 'Smileys', emojis: ['😀', '😃', '😄', '😁', '😅', '🤣', '🙃', '😉', '😇', '🥰', '😍', '🤩', '😘'] },
    { name: 'Gestures', emojis: ['👍', '👎', '👏', '🙌', '👐', '🤲', '🤝', '👊', '✊', '🤛', '✌️', '🤞', '💪'] },
    { name: 'Hearts & Symbols', emojis: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💔', '❣️', '💕', '💞', '💯'] },
    { name: 'Celebration', emojis: ['🎉', '🎊', '🎈', '🎂', '🎁', '🏆', '🥇', '⭐', '🌟', '💥', '🔥', '⚡', '🚀'] },
  ];

  // Scroll
  showScrollButton = false;
  newMessagesWhileScrolled = 0;
  private isNearBottom = true;

  // New chat
  showNewChatPicker = false;
  newChatSearch = '';

  // Circles gate the chat: only accepted circle members can be messaged.
  circleUserIds = new Set<number>();
  circleIds = new Map<number, number>();

  // Data
  conversations: ChatConversation[] = [];
  users: ChatUser[] = [];
  activeConversation: ChatConversation | null = null;
  messages: ChatMessage[] = [];

  // Timers
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private typingTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private longPressTimer: ReturnType<typeof setTimeout> | null = null;
  private messageUiHideTimer: ReturnType<typeof setTimeout> | null = null;

  // FIX: per-message double-tap tracking
  private lastTapTimeByMessage = new Map<number, number>();

  // Gesture tracking
  private gestureStartX = 0;
  private gestureStartY = 0;
  private gesturePointerId: number | null = null;
  private gestureMessageId: number | null = null;
  private isSwiping = false;
  private cancelTap = false;
  private isHoverDevice = false;

  // ── Timeline ──────────────────────────────────────────────────────────────
  get timelineEntries(): ChatTimelineEntry[] {
    const timeline: ChatTimelineEntry[] = [];
    let previousDayKey: string | null = null;
    const query = this.threadSearchQuery.trim().toLowerCase();

    this.messages.forEach((message) => {
      if (this.showStarredOnly && !this.starredMessageIds.has(message.messageId)) {
        return;
      }

      if (query) {
        const textMatch = (message.messageText || '').toLowerCase().includes(query);
        const fileMatch = (message.attachmentFileName || '').toLowerCase().includes(query);
        if (!textMatch && !fileMatch) {
          return;
        }
      }

      const dayKey = this.dayKey(message.sentAt);
      if (dayKey && dayKey !== previousDayKey) {
        timeline.push({ kind: 'day', dayKey, dayLabel: this.formatDayLabel(message.sentAt) });
        previousDayKey = dayKey;
      }
      timeline.push({ kind: 'message', message });
    });
    return timeline;
  }

  // ── Computed ──────────────────────────────────────────────────────────────
  get unreadCount(): number {
    return this.conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  }

  get mobileConversationView(): boolean {
    return !!this.activeConversation;
  }

  get canSend(): boolean {
    return (
        !!this.activeConversation &&
        this.canSendToActiveUser &&
        (!!this.composer.trim() || !!this.selectedAttachment) &&
        !this.isSending
    );
  }

  get canSendToActiveUser(): boolean {
    const conversation = this.activeConversation;
    return canMessage(
        conversation
            ? { userId: conversation.otherUserId, active: conversation.otherUserActive }
            : null,
        this.circleUserIds
    );
  }

  get filteredNewChatUsers(): ChatUser[] {
    return filterCircleUsers(this.users, this.circleUserIds, this.newChatSearch);
  }

  /** True when the user is in the accepted circle, so chat is allowed. */
  isInMyCircle(userId: number): boolean {
    return isInCircle(this.circleUserIds, userId);
  }

  /** Only conversations with accepted circle members are listed. */
  get visibleConversations(): ChatConversation[] {
    return filterCircleConversations(this.conversations, this.circleUserIds);
  }

  /** Conversations with users outside the circle stay visible but read-only. */
  conversationLocked(conversation: ChatConversation | null): boolean {
    return !!conversation && !this.isInMyCircle(conversation.otherUserId);
  }

  /** Whether the signed-in user has any accepted circle member to chat with. */
  get hasCircleMembers(): boolean {
    return this.circleUserIds.size > 0;
  }

  /** The reason the composer is locked, used for the inline note. */
  get chatLockedReason(): string {
    const conversation = this.activeConversation;
    return messageLockReason(
        conversation
            ? { userId: conversation.otherUserId, active: conversation.otherUserActive }
            : null,
        this.circleUserIds
    );
  }

  get isChatLocked(): boolean {
    return !!this.chatLockedReason;
  }

  isTyping(): boolean {
    return !!this.typingUserId && this.typingUserId === this.activeConversation?.otherUserId;
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  constructor() {
    // Detect hover capability once
    this.isHoverDevice = this.prefersHover();

    this.destroyRef.onDestroy(() => {
      this.stopHeartbeat();
      [
        this.typingTimer, this.typingTimeoutTimer,
        this.longPressTimer, this.messageUiHideTimer
      ].forEach(t => { if (t) clearTimeout(t); });
      this.clearAttachmentPreviewState();
    });

    this.chat.currentUserId$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((id) => {
      this.currentUserId = id;
    });

    this.chat.socketEvents$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if ('type' in event) {
        if (event.type === 'SEEN' || event.type === 'TYPING') {
          this.applySeenOrTypingEvent(event as ChatSeenOrTypingEvent);
          return;
        }
        if (event.type === 'PRESENCE') {
          this.applyPresenceEvent(event as ChatPresenceEvent);
          return;
        }
        if (event.type === 'MESSAGE_DELETED') {
          this.applyDeleteEvent(event as ChatDeleteEvent);
          return;
        }
        if (event.type === 'MESSAGE_EDITED') {
          this.applyEditEvent(event as ChatEditEvent);
          return;
        }
      }

      if (!('messageId' in event)) return;

      const msg = event as ChatMessage;
      this.upsertConversationFromMessage(msg);
      if (this.activeConversation?.conversationId === msg.conversationId) {
        this.loadReactionsForMessages([msg]);
        this.mergeIncomingMessage(msg);
        if (this.isNearBottom) {
          this.scrollToBottom();
        } else if (!msg.mine) {
          this.newMessagesWhileScrolled++;
        }
      }
    });
  }

  // ── Toggle ────────────────────────────────────────────────────────────────
  toggle(): void {
    this.isOpen = !this.isOpen;
    if (this.isOpen) {
      this.bootstrapChat();
    } else {
      this.clearActiveMessageState();
      this.chat.publishPresence(this.currentUserId ?? 0, false);
      this.chat.markOffline().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
      this.stopHeartbeat();
    }
  }

  // ── Scroll ────────────────────────────────────────────────────────────────
  onMessagesScroll(event: Event): void {
    const el = event.target as HTMLDivElement;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    this.isNearBottom = distFromBottom < SCROLL_THRESHOLD;
    this.showScrollButton = !this.isNearBottom;
    if (this.isNearBottom) this.newMessagesWhileScrolled = 0;
  }

  scrollToBottomSmooth(): void {
    this.showScrollButton = false;
    this.newMessagesWhileScrolled = 0;
    this.messageScroller?.nativeElement.scrollTo({ top: 999999, behavior: 'smooth' });
  }

  // ── Hover / Active state management ──────────────────────────────────────
  /**
   * FIX: isMessageActive now drives the CSS class .msg-ui-active on the parent
   * .chat-message element, which raises its z-index above siblings so floating
   * reactions/actions don't get clipped.
   */
  isMessageActive(messageId: number): boolean {
    if (this.selectMode) return false;
    return this.hoveredMessageId === messageId || this.activeMessageId === messageId;
  }

  onMessageMouseEnter(messageId: number): void {
    if (!this.isHoverDevice) return;
    this.cancelMessageUiHide();
    this.hoveredMessageId = messageId;
    // Do NOT set activeMessageId here — hover device uses hoveredMessageId only
  }

  onMessageMouseLeave(event: MouseEvent, messageId: number): void {
    if (!this.isHoverDevice) return;
    const nextTarget = event.relatedTarget as HTMLElement | null;
    // If mouse is moving into the floating UI, don't dismiss
    if (nextTarget?.closest('.msg-float-ui, .msg-actions, .reactions-bar')) return;
    this.scheduleClearHoveredMessage(messageId);
  }

  onFloatingUiEnter(messageId: number): void {
    if (!this.isHoverDevice) return;
    this.cancelMessageUiHide();
    this.hoveredMessageId = messageId;
  }

  onFloatingUiLeave(messageId: number): void {
    if (!this.isHoverDevice) return;
    this.scheduleClearHoveredMessage(messageId);
  }

  // ── Conversations ─────────────────────────────────────────────────────────
  closeConversation(): void {
    this.activeConversation = null;
    this.messages = [];
    this.showNewChatPicker = false;
    this.threadSearchOpen = false;
    this.threadSearchQuery = '';
    this.showStarredOnly = false;
    this.showEmojiPicker = false;
    this.replyingToMessage = null;
    this.clearActiveMessageState();
    this.exitSelectMode();
    this.showScrollButton = false;
    this.newMessagesWhileScrolled = 0;
  }

  chooseConversation(conversation: ChatConversation): void {
    this.activeConversation = conversation;
    this.showNewChatPicker = false;
    this.threadSearchOpen = false;
    this.threadSearchQuery = '';
    this.showStarredOnly = false;
    this.showEmojiPicker = false;
    this.replyingToMessage = null;
    this.clearActiveMessageState();
    this.exitSelectMode();
    this.showScrollButton = false;
    this.newMessagesWhileScrolled = 0;
    this.chat.subscribeToConversation(conversation.conversationId);
    this.typingUserId = null;
    this.loadMessages(conversation.otherUserId);
  }

  startConversation(user: ChatUser): void {
    const existing = this.conversations.find((c) => c.otherUserId === user.userId);
    if (existing) { this.chooseConversation(existing); return; }
    const draft: ChatConversation = {
      conversationId: Date.now() * -1,
      otherUserId: user.userId,
      otherUserName: user.name,
      otherUserEmail: user.email,
      otherUserOnline: user.online,
      otherUserLastSeenAt: user.lastSeenAt,
      otherUserProfilePictureUrl: user.profilePictureUrl ?? null,
      otherUserActive: user.active !== false,
      lastMessage: '',
      lastMessageAt: null,
      unreadCount: 0,
    };
    this.activeConversation = draft;
    this.messages = [];
    this.showNewChatPicker = false;
    this.threadSearchOpen = false;
    this.threadSearchQuery = '';
    this.showStarredOnly = false;
    this.showEmojiPicker = false;
  }

  // ── Send ──────────────────────────────────────────────────────────────────
  send(): void {
    const text = this.composer.trim();
    if ((!text && !this.selectedAttachment) || !this.activeConversation ||
        !this.currentUserId || this.isSending || !this.canSendToActiveUser) return;

    this.isSending = true;
    const receiverId = this.activeConversation.otherUserId;

    this.chat
        .sendMessage(receiverId, text, this.selectedAttachment,
            this.replyingToMessage?.messageId ?? null, null)
        .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => (this.isSending = false)))
        .subscribe((msg) => {
          this.mergeIncomingMessage(msg);
          this.upsertConversationFromMessage(msg);
          this.reloadConversationsOnly();
          this.scrollToBottom();
          this.composer = '';
          this.clearAttachment();
          this.replyingToMessage = null;
          if (this.activeConversation && this.currentUserId) {
            this.chat.publishTyping(this.activeConversation.conversationId, this.currentUserId, false);
          }
        });
  }

  onEnterKey(event: Event): void {
    const e = event as KeyboardEvent;
    if (!e.shiftKey) { e.preventDefault(); this.send(); }
  }

  onComposerInput(): void {
    if (!this.activeConversation || !this.currentUserId || !this.canSendToActiveUser) return;
    this.chat.publishTyping(this.activeConversation.conversationId, this.currentUserId, true);
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => {
      if (this.activeConversation && this.currentUserId) {
        this.chat.publishTyping(this.activeConversation.conversationId, this.currentUserId, false);
      }
    }, 1500);
  }

  // ── Reply / Edit / Delete ─────────────────────────────────────────────────
  startReply(message: ChatMessage): void {
    this.replyingToMessage = message;
    this.clearActiveMessageState();
  }

  cancelReply(): void { this.replyingToMessage = null; }

  startEdit(message: ChatMessage): void {
    if (!this.canEdit(message)) return;
    if (this.replyingToMessage?.messageId === message.messageId) this.replyingToMessage = null;
    this.editingMessageId = message.messageId;
    this.editDraft = message.messageText ?? '';
    this.clearActiveMessageState();
  }

  cancelEdit(): void { this.editingMessageId = null; this.editDraft = ''; }

  saveEdit(message: ChatMessage): void {
    const next = this.editDraft.trim();
    if (!next || next === (message.messageText ?? '').trim()) { this.cancelEdit(); return; }
    this.chat.editMessage(message.messageId, next)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((updated) => {
          this.messages = this.messages.map((m) => {
            if (m.messageId === updated.messageId) {
              return updated;
            }
            return m.replyToMessageId === updated.messageId
              ? { ...m, replyMessageText: this.previewTextOf(updated) }
              : m;
          });
          this.reloadConversationsOnly();
          this.cancelEdit();
        });
  }

  onEditEnter(event: Event, message: ChatMessage): void {
    const e = event as KeyboardEvent;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); this.saveEdit(message); }
  }

  canEdit(message: ChatMessage): boolean { return message.mine; }

  deleteMessage(message: ChatMessage): void {
    if (!this.canDelete(message)) return;
    this.confirmDialog
      .confirmDelete({ itemLabel: 'this message' })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.performDeleteMessage(message));
  }

  private performDeleteMessage(message: ChatMessage): void {
    this.clearActiveMessageState();
    this.chat.deleteMessageById(message.messageId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((res) => {
          this.messages = this.messages.filter((m) => m.messageId !== res.messageId);
          this.reloadConversationsOnly();
        });
  }

  canDelete(message: ChatMessage): boolean {
    return !!message.messageId;
  }

  // ── Multi-select delete ───────────────────────────────────────────────────
  /** Only the sender, and only within the 24-hour window the server allows, may delete. */
  canSelectForDelete(message: ChatMessage): boolean {
    if (!message.messageId || !message.mine || !message.sentAt) return false;
    const sent = new Date(message.sentAt).getTime();
    return !Number.isNaN(sent) && Date.now() - sent <= 24 * 60 * 60 * 1000;
  }

  toggleSelectMode(): void {
    this.selectMode = !this.selectMode;
    this.selection.clear();
    this.clearActiveMessageState();
  }

  exitSelectMode(): void {
    this.selectMode = false;
    this.selection.clear();
  }

  toggleMessageSelection(message: ChatMessage): void {
    if (this.canSelectForDelete(message)) this.selection.toggle(message.messageId);
  }

  /** In select mode a tap anywhere on a deletable row toggles it. */
  onMessageRowClick(message: ChatMessage): void {
    if (this.selectMode) this.toggleMessageSelection(message);
  }

  /** Message ids on screen that may still be deleted. */
  get selectableMessageIds(): number[] {
    return this.messages.filter((m) => this.canSelectForDelete(m)).map((m) => m.messageId);
  }

  get allSelectableSelected(): boolean {
    return this.selection.allSelected(this.selectableMessageIds);
  }

  toggleSelectAll(): void {
    this.selection.toggleAll(this.selectableMessageIds);
  }

  deleteSelectedMessages(): void {
    const ids = this.selection.ids();
    if (!ids.length || this.bulkDeleting) return;
    this.confirmDialog
      .confirmDelete({ itemLabel: `${ids.length} selected ${ids.length === 1 ? 'message' : 'messages'}` })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.performBulkDeleteMessages(ids));
  }

  private performBulkDeleteMessages(ids: number[]): void {
    this.bulkDeleting = true;
    this.chat.deleteMessagesByIds(ids).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.bulkDeleting = false;
        this.selection.clear();
        const removed = new Set(ids);
        this.messages = this.messages.filter((m) => !removed.has(m.messageId));
        this.toast.success(`${ids.length} ${ids.length === 1 ? 'message' : 'messages'} deleted.`);
        this.reloadConversationsOnly();
        if (!this.messages.some((m) => this.canSelectForDelete(m))) this.selectMode = false;
      },
      error: (error) => {
        this.bulkDeleting = false;
        this.toast.error(apiErrorMessage(error, 'Unable to delete the selected messages right now.'));
      }
    });
  }

  // ── Teams / WhatsApp / Instagram Feature Helpers ──────────────────────────
  toggleStarMessage(message: ChatMessage): void {
    if (this.starredMessageIds.has(message.messageId)) {
      this.starredMessageIds.delete(message.messageId);
    } else {
      this.starredMessageIds.add(message.messageId);
      this.vibrateLight();
    }
    this.clearActiveMessageState();
  }

  isMessageStarred(messageId: number): boolean {
    return this.starredMessageIds.has(messageId);
  }

  toggleThreadSearch(): void {
    this.threadSearchOpen = !this.threadSearchOpen;
    if (!this.threadSearchOpen) {
      this.threadSearchQuery = '';
    }
  }

  toggleStarredFilter(): void {
    this.showStarredOnly = !this.showStarredOnly;
  }

  toggleEmojiPicker(): void {
    this.showEmojiPicker = !this.showEmojiPicker;
  }

  insertEmoji(emoji: string): void {
    this.composer += emoji;
  }

  formatMessageContent(text: string | null): SafeHtml {
    if (!text) return '';
    let escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

    escaped = escaped.replace(/`([^`]+)`/g, '<code class="cw-inline-code">$1</code>');
    escaped = escaped.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    escaped = escaped.replace(/(^|[^\*])\*([^\*]+)\*([^\*]|$)/g, '$1<em>$2</em>$3');
    escaped = escaped.replace(/~([^~]+)~/g, '<del>$1</del>');
    escaped = escaped.replace(/\n/g, '<br>');

    return this.sanitizer.bypassSecurityTrustHtml(escaped);
  }

  getInlineImageUrl(message: ChatMessage): SafeResourceUrl | null {
    if (!this.isImageAttachment(message)) return null;
    if (this.inlineImageUrls.has(message.messageId)) {
      return this.inlineImageUrls.get(message.messageId) ?? null;
    }
    this.loadInlineImage(message);
    return null;
  }

  private loadInlineImage(message: ChatMessage): void {
    if (!message.messageId || this.inlineImageUrls.has(message.messageId)) return;
    this.inlineImageUrls.set(message.messageId, ''); // mark loading
    this.chat.downloadAttachment(message.messageId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          const normalized = this.normalizeAttachmentBlob(blob, message);
          const url = URL.createObjectURL(normalized);
          const safeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
          this.inlineImageUrls.set(message.messageId, safeUrl);
          this.cdr.markForCheck();
        },
        error: () => {
          this.inlineImageUrls.delete(message.messageId);
        }
      });
  }

  // ── Reactions ─────────────────────────────────────────────────────────────
  reactToMessage(message: ChatMessage, emoji: string): void {
    if (this.editingMessageId === message.messageId) this.cancelEdit();
    this.toggleReaction(message, emoji);
  }

  removeReaction(message: ChatMessage, emoji: string): void {
    this.chat.removeReaction(message.messageId, emoji)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((reactions) => {
          this.messageReactions = { ...this.messageReactions, [message.messageId]: reactions };
        });
  }

  reactionsForMessage(messageId: number): ChatMessageReaction[] {
    return this.messageReactions[messageId] ?? [];
  }

  toggleReaction(message: ChatMessage, emoji: string): void {
    this.clearActiveMessageState();
    this.vibrateLight();
    const mine = this.reactionsForMessage(message.messageId).find(r => r.emoji === emoji && r.mine);
    const request$ = mine
        ? this.chat.removeReaction(message.messageId, emoji)
        : this.chat.reactToMessage(message.messageId, emoji);
    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((reactions) => {
      this.messageReactions = { ...this.messageReactions, [message.messageId]: reactions };
    });
  }

  // ── Pointer / Gesture handling ─────────────────────────────────────────────
  /**
   * FIX: The key problem was that clicking emoji buttons on one message
   * could register as a tap on a nearby message due to z-index overlap.
   * Solution: `shouldIgnoreGesture` correctly stops gesture handling for
   * interactive child elements. The parent `.chat-message` now gets
   * `z-index: 50` via `.msg-ui-active` so its floating UI sits above siblings.
   */
  onMessagePointerDown(event: PointerEvent, message: ChatMessage): void {
    if (this.selectMode) return;
    if (!event.isPrimary || this.shouldIgnoreGesture(event)) return;
    this.gesturePointerId = event.pointerId;
    this.gestureMessageId = message.messageId;
    this.gestureStartX = event.clientX;
    this.gestureStartY = event.clientY;
    this.isSwiping = false;
    this.cancelTap = false;
    this.startLongPress(message.messageId);
  }

  onMessagePointerMove(event: PointerEvent, message: ChatMessage): void {
    if (this.gesturePointerId !== event.pointerId ||
        this.gestureMessageId !== message.messageId) return;
    const dx = event.clientX - this.gestureStartX;
    const dy = event.clientY - this.gestureStartY;

    if (Math.abs(dy) > 14) {
      this.cancelLongPress();
      this.cancelTap = true;
    }

    if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      this.cancelLongPress();
      this.isSwiping = true;
      this.cancelTap = true;
      this.swipeMessageId = message.messageId;
      this.swipeTranslateX = Math.min(dx, 70);
    } else if (dx < -5 && this.swipeMessageId === message.messageId) {
      this.resetSwipe();
    }
  }

  onMessagePointerUp(event: PointerEvent, message: ChatMessage): void {
    if (this.gesturePointerId !== event.pointerId ||
        this.gestureMessageId !== message.messageId) return;
    this.cancelLongPress();

    const dx = event.clientX - this.gestureStartX;
    const dy = event.clientY - this.gestureStartY;

    if (this.isSwiping) {
      if (dx >= 50) { this.startReply(message); this.vibrateLight(); }
      this.resetSwipe();
      this.resetGestureState();
      return;
    }

    if (!this.cancelTap && Math.abs(dx) < 12 && Math.abs(dy) < 12) {
      this.onMessageTap(message);
    }
    this.resetGestureState();
  }

  onMessagePointerCancel(): void {
    this.cancelLongPress();
    this.resetSwipe();
    this.resetGestureState();
  }

  /**
   * FIX: Double-tap uses the exact message object passed in, not a lookup.
   * Single-tap activates the toolbar for non-hover devices.
   */
  onMessageTap(message: ChatMessage): void {
    const now = Date.now();
    const lastTap = this.lastTapTimeByMessage.get(message.messageId) ?? 0;

    if (lastTap > 0 && now - lastTap < 350) {
      this.lastTapTimeByMessage.set(message.messageId, 0);
      this.toggleReaction(message, '❤️');
      return;
    }

    this.lastTapTimeByMessage.set(message.messageId, now);

    if (!this.isHoverDevice) {
      if (this.activeMessageId === message.messageId) {
        // Second tap on same message dismisses
        this.clearActiveMessageState();
      } else {
        this.activeMessageId = message.messageId;
      }
    }
  }

  @HostListener('document:pointerdown', ['$event'])
  onDocumentPointerDown(event: PointerEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    // Don't dismiss if clicking inside the chat widget
    if (target.closest('.chat-message, .msg-float-ui, .msg-actions, .reactions-bar, .msg-reactions')) return;
    this.clearActiveMessageState();
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.clearActiveMessageState();
    this.cancelEdit();
  }

  messageTransform(messageId: number): string | null {
    if (this.swipeMessageId !== messageId) return null;
    return `translateX(${this.swipeTranslateX}px)`;
  }

  // ── Jump to message ───────────────────────────────────────────────────────
  jumpToMessage(messageId: number | null | undefined): void {
    if (!messageId) return;
    const el = this.messageScroller?.nativeElement.querySelector<HTMLElement>(
        `[data-message-id="${messageId}"]`
    );
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    this.highlightedMessageId = messageId;
    setTimeout(() => { if (this.highlightedMessageId === messageId) this.highlightedMessageId = null; }, 1800);
  }

  // ── Attachment ────────────────────────────────────────────────────────────
  triggerAttachment(): void { this.attachmentInput?.nativeElement.click(); }

  onAttachmentSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (file && file.size > MAX_ATTACHMENT_BYTES) {
      this.toast.error(`The file is ${formatBytes(file.size)}. The limit is ${formatBytes(MAX_ATTACHMENT_BYTES)}.`);
      input.value = '';
      this.selectedAttachment = null;
      return;
    }
    this.selectedAttachment = file;
  }

  clearAttachment(): void {
    this.selectedAttachment = null;
    if (this.attachmentInput) this.attachmentInput.nativeElement.value = '';
  }

  openAttachment(message: ChatMessage): void {
    if (!message.attachmentFileName) return;
    if (!this.isPreviewSupported(message)) { this.downloadAttachment(message); return; }
    this.attachmentPreviewLoading = true;
    this.attachmentPreviewOpen = true;
    this.attachmentPreviewName = message.attachmentFileName;
    this.chat.downloadAttachment(message.messageId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (blob) => {
            const normalized = this.normalizeAttachmentBlob(blob, message);
            const url = URL.createObjectURL(normalized);
            this.clearAttachmentPreviewState(false);
            this.attachmentPreviewOpen = true;
            this.attachmentPreviewName = message.attachmentFileName ?? 'attachment';
            this.attachmentPreviewUrl = url;
            this.attachmentPreviewSafeUrl = this.sanitizer.bypassSecurityTrustResourceUrl(url);
            this.attachmentPreviewType = this.resolveAttachmentPreviewType(message);
            this.attachmentPreviewLoading = false;
          },
          error: () => {
            this.attachmentPreviewLoading = false;
            this.attachmentPreviewOpen = false;
            this.downloadAttachment(message);
          },
        });
  }

  closeAttachmentPreview(): void { this.clearAttachmentPreviewState(); }

  downloadPreviewAttachment(): void {
    if (!this.attachmentPreviewUrl) return;
    const a = document.createElement('a');
    a.href = this.attachmentPreviewUrl;
    a.download = this.attachmentPreviewName || 'attachment';
    a.click();
  }

  downloadAttachment(message: ChatMessage): void {
    if (!message.attachmentFileName) return;
    this.chat.downloadAttachment(message.messageId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((blob) => {
          this.downloadBlob(
              this.normalizeAttachmentBlob(blob, message),
              message.attachmentFileName || 'attachment'
          );
        });
  }

  // ── Display helpers ───────────────────────────────────────────────────────
  displayConversationName(conversation: ChatConversation): string {
    return conversation.otherUserActive === false
        ? `${conversation.otherUserName} (Disabled)`
        : conversation.otherUserName;
  }

  getActiveConversationStatus(): string {
    if (!this.activeConversation) return '';
    if (this.activeConversation.otherUserOnline) return 'Active now';
    if (this.activeConversation.otherUserLastSeenAt) {
      return `Last seen ${this.formatLastSeen(this.activeConversation.otherUserLastSeenAt)}`;
    }
    return 'Offline';
  }

  formatMessageTime(value: string | null): string {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  formatMessageDisplayTime(value: string): string {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const now = new Date();
    if (now.toDateString() === d.toDateString()) {
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    const diff = Math.floor((now.getTime() - d.getTime()) / 86400000);
    if (diff < 7) {
      return `${d.toLocaleDateString([], { weekday: 'short' })} ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    }
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  // ── TrackBy ───────────────────────────────────────────────────────────────
  trackByTimelineEntry(_: number, entry: ChatTimelineEntry): string | number {
    return entry.kind === 'message' && entry.message
        ? `msg-${entry.message.messageId}`
        : `day-${entry.dayKey}`;
  }

  trackByReaction(_: number, reaction: ChatMessageReaction): string { return reaction.emoji; }

  // ── Avatar / Emoji helpers ────────────────────────────────────────────────
  shouldShowAvatar(message: ChatMessage): boolean {
    const idx = this.messages.findIndex(m => m.messageId === message.messageId);
    if (idx === -1) return false;
    const next = this.messages[idx + 1];
    return !next || next.mine !== message.mine;
  }

  isEmojiOnly(message: ChatMessage): boolean {
    const text = (message.messageText || '').trim();
    if (!text || message.attachmentFileName) return false;
    const emojiRegex = /^(\p{Emoji_Presentation}|\p{Extended_Pictographic}){1,3}$/u;
    return emojiRegex.test(text);
  }

  isImageAttachment(message: ChatMessage): boolean {
    return this.attachmentPreviewKind(message) === 'image';
  }

  /** How an attachment can be previewed: image, video, audio, pdf, or null when it cannot. */
  attachmentPreviewKind(message: ChatMessage): MediaPreviewKind {
    if (!message.attachmentFileName) return null;
    return previewKindFor(message.attachmentContentType, message.attachmentFileName);
  }

  /** A Font Awesome icon for an attachment that has no inline preview. */
  attachmentIcon(message: ChatMessage): string {
    const kind = this.attachmentPreviewKind(message);
    return ATTACHMENT_ICONS[kind ?? 'other'] ?? ATTACHMENT_ICONS['other'];
  }

  onImageError(event: Event): void {
    (event.target as HTMLImageElement).style.display = 'none';
  }

  conversationAvatar(conversation: ChatConversation): string | null {
    return conversation.otherUserProfilePictureUrl ?? null;
  }

  userAvatar(user: ChatUser): string | null {
    return user.profilePictureUrl ?? null;
  }

  // ── Private: socket events ────────────────────────────────────────────────
  private applySeenOrTypingEvent(event: ChatSeenOrTypingEvent): void {
    if (event.type === 'TYPING') {
      if (event.conversationId !== this.activeConversation?.conversationId) return;
      if (event.typing) {
        this.typingUserId = event.userId ?? null;
        if (this.typingTimeoutTimer) clearTimeout(this.typingTimeoutTimer);
        this.typingTimeoutTimer = setTimeout(() => { this.typingUserId = null; }, 4000);
      } else {
        this.typingUserId = null;
        if (this.typingTimeoutTimer) clearTimeout(this.typingTimeoutTimer);
      }
    }
  }

  private applyPresenceEvent(event: ChatPresenceEvent): void {
    this.users = this.users.map(u =>
        u.userId === event.userId ? { ...u, online: event.online, lastSeenAt: event.lastSeenAt } : u
    );
    this.conversations = this.conversations.map(c =>
        c.otherUserId === event.userId
            ? { ...c, otherUserOnline: event.online, otherUserLastSeenAt: event.lastSeenAt }
            : c
    );
    if (this.activeConversation?.otherUserId === event.userId) {
      this.activeConversation = {
        ...this.activeConversation,
        otherUserOnline: event.online,
        otherUserLastSeenAt: event.lastSeenAt,
      };
    }
  }

  private applyDeleteEvent(event: ChatDeleteEvent): void {
    if (this.activeConversation?.conversationId === event.conversationId) {
      this.messages = this.messages.filter(m => m.messageId !== event.messageId);
    }
    this.reloadConversationsOnly();
  }

  private applyEditEvent(event: ChatEditEvent): void {
    if (this.activeConversation?.conversationId === event.message.conversationId) {
      this.messages = this.messages.map(m =>
          m.messageId === event.message.messageId ? event.message : m
      );
    }
    this.reloadConversationsOnly();
  }

  // ── Private: data loading ─────────────────────────────────────────────────
  private bootstrapChat(): void {
    this.isLoading = true;
    this.chat.ensureCurrentUser()
        .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => (this.isLoading = false)))
        .subscribe(() => {
          this.chat.connectSocket();
          this.chat.subscribePresence();
          if (this.currentUserId) this.chat.publishPresence(this.currentUserId, true);
          this.chat.heartbeat().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
          this.startHeartbeat();
          this.reloadLists();
        });
  }

  private reloadLists(): void {
    this.reloadConversationsOnly();
    this.reloadCircleMembers();
    forkJoin({ all: this.chat.listUsers(), active: this.chat.listActiveUsers() })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(({ all, active }) => {
          const activeMap = new Map(active.map(u => [u.userId, u]));
          this.users = all.map(u => {
            const a = activeMap.get(u.userId);
            return a ? { ...u, online: a.online, lastSeenAt: a.lastSeenAt } : u;
          });
          this.applyActiveFlagsToConversations();
        });
  }

  /** Loads the accepted circle, which decides who can be messaged. */
  private reloadCircleMembers(): void {
    this.circles.list()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (response) => {
            const members = response.circles ?? [];
            this.circleUserIds = new Set(members.map((member) => member.userId));
            this.circleIds = new Map(members.map((member) => [member.userId, member.circleId]));
            if (this.activeConversation) {
              this.activeConversation = { ...this.activeConversation };
            } else {
              const firstVisible = this.visibleConversations[0];
              if (firstVisible) this.chooseConversation(firstVisible);
            }
          },
          error: () => {
            this.circleUserIds = new Set<number>();
            this.circleIds = new Map<number, number>();
          }
        });
  }

  /** Removes a person from the circle; chat with them is locked afterwards. */
  removeFromCircle(conversation: ChatConversation): void {
    const circleId = this.circleIds.get(conversation.otherUserId);
    if (!circleId) {
      this.toast.error('This person is not in your circle.');
      return;
    }
    this.confirmDialog
      .confirm({
        title: 'Remove from circle',
        message: `Remove ${conversation.otherUserName} from your circle? Chat with them will be locked until you send a new request and they accept.`,
        confirmText: 'Remove',
        tone: 'danger',
        icon: 'fa-user-minus'
      })
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.circles.remove(circleId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
          next: () => {
            this.circleUserIds.delete(conversation.otherUserId);
            this.circleIds.delete(conversation.otherUserId);
            if (this.activeConversation) {
              this.activeConversation = { ...this.activeConversation };
            }
            this.toast.success(`${conversation.otherUserName} was removed from your circle.`);
          },
          error: (error: HttpErrorResponse) => {
            this.toast.error(apiErrorMessage(error, 'Unable to remove them from your circle right now.'));
          }
        });
      });
  }

  private reloadConversationsOnly(): void {
    this.chat.listConversations()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((items) => {
          const userMap = new Map(this.users.map(u => [u.userId, u.active]));
          this.conversations = items.map(c => ({
            ...c,
            otherUserActive: c.otherUserActive ?? userMap.get(c.otherUserId) ?? true,
          }));
          if (items.length && !this.activeConversation) {
            const firstVisible = this.visibleConversations[0];
            if (firstVisible) this.chooseConversation(firstVisible);
          }
          if (this.activeConversation) {
            const matched = this.conversations.find(
                c => c.conversationId === this.activeConversation?.conversationId
            );
            if (matched) this.activeConversation = matched;
          }
        });
  }

  private loadMessages(otherUserId: number): void {
    this.chat.conversationMessages(otherUserId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((res) => {
          const items = [...res.items].reverse();
          const byId = new Map(items.map((item) => [item.messageId, item]));
          this.messages = items.map((item) => {
            if (!item.replyToMessageId || item.replyMessageText) {
              return item;
            }
            const source = byId.get(item.replyToMessageId);
            return source ? { ...item, replyMessageText: this.previewTextOf(source) } : item;
          });
          this.selection.retainOnly(this.selectableMessageIds);
          this.loadReactionsForMessages(this.messages);
          this.markConversationRead(otherUserId);
          this.scrollToBottom();
        });
  }

  private markConversationRead(otherUserId: number): void {
    this.conversations = this.conversations.map(c =>
        c.otherUserId === otherUserId ? { ...c, unreadCount: 0 } : c
    );
    if (this.activeConversation?.conversationId && this.currentUserId) {
      this.chat.publishSeen(
          this.activeConversation.conversationId,
          this.currentUserId,
          otherUserId
      );
    }
  }

  private mergeIncomingMessage(message: ChatMessage): void {
    const resolved = this.withReplyPreview(message);
    const idx = this.messages.findIndex(m => m.messageId === resolved.messageId);
    if (idx >= 0) {
      const updated = [...this.messages];
      updated[idx] = resolved;
      this.messages = updated;
    } else {
      this.messages = [...this.messages, resolved];
    }
  }

  /**
   * The send endpoint returns the new message before it knows the quoted text. Resolve it from the
   * message already in the thread so the reply shows the original text immediately, not its id.
   */
  private withReplyPreview(message: ChatMessage): ChatMessage {
    if (!message.replyToMessageId || message.replyMessageText) {
      return message;
    }
    const source = this.messages.find((item) => item.messageId === message.replyToMessageId);
    return source ? { ...message, replyMessageText: this.previewTextOf(source) } : message;
  }

  private previewTextOf(message: ChatMessage): string {
    const text = (message.messageText ?? '').trim();
    if (text) {
      return text;
    }
    if (message.attachmentFileName) {
      return `📎 ${message.attachmentFileName}`;
    }
    return message.reactionEmoji || 'Message';
  }

  /** Text shown in a quoted reply, falling back to the loaded source message. */
  replyPreview(message: ChatMessage): string {
    const quoted = (message.replyMessageText ?? '').trim();
    if (quoted) {
      return quoted;
    }
    const source = message.replyToMessageId
      ? this.messages.find((item) => item.messageId === message.replyToMessageId)
      : undefined;
    return source ? this.previewTextOf(source) : 'Message';
  }

  private upsertConversationFromMessage(message: ChatMessage): void {
    const existing = this.conversations.find(c => c.conversationId === message.conversationId);
    if (existing) {
      const shouldIncrement = !message.mine &&
          this.activeConversation?.conversationId !== message.conversationId;
      this.conversations = this.conversations.map(c =>
          c.conversationId === message.conversationId
              ? {
                ...c,
                lastMessage: message.messageText ||
                    (message.attachmentFileName ? `📎 ${message.attachmentFileName}` : ''),
                lastMessageAt: message.sentAt,
                unreadCount: shouldIncrement ? c.unreadCount + 1 : c.unreadCount,
              }
              : c
      );
    } else {
      this.reloadConversationsOnly();
    }
  }

  private applyActiveFlagsToConversations(): void {
    const activeByUser = new Map(this.users.map(u => [u.userId, u.active !== false]));
    this.conversations = this.conversations.map(c => ({
      ...c,
      otherUserActive: activeByUser.get(c.otherUserId) ?? c.otherUserActive ?? true,
    }));
    if (this.activeConversation) {
      this.activeConversation = {
        ...this.activeConversation,
        otherUserActive:
            activeByUser.get(this.activeConversation.otherUserId) ??
            this.activeConversation.otherUserActive ?? true,
      };
    }
  }

  // ── Heartbeat ─────────────────────────────────────────────────────────────
  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      this.chat.heartbeat().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    }, 60000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
  }

  // ── Gesture helpers ───────────────────────────────────────────────────────
  private prefersHover(): boolean {
    return typeof window !== 'undefined' &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  }

  private vibrateLight(): void {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(8);
  }

  /**
   * FIX: Comprehensive list of elements that should NOT trigger gesture logic.
   * This prevents emoji reaction buttons from registering as taps on the message.
   */
  private shouldIgnoreGesture(event: PointerEvent): boolean {
    const target = event.target as HTMLElement | null;
    if (!target) return true;
    return !!target.closest(
        'button, textarea, input, a, ' +
        '.msg-float-ui, .msg-actions, .reactions-bar, .msg-reactions, ' +
        '.reaction-pill, .attachment-chip, .reply-context-btn, ' +
        '.edit-shell, .swipe-reply-hint'
    );
  }

  private clearActiveMessageState(): void {
    this.cancelMessageUiHide();
    this.activeMessageId = null;
    this.hoveredMessageId = null;
  }

  private scheduleClearHoveredMessage(messageId: number): void {
    this.cancelMessageUiHide();
    this.messageUiHideTimer = setTimeout(() => {
      if (this.hoveredMessageId === messageId) this.hoveredMessageId = null;
    }, 250);
  }

  private cancelMessageUiHide(): void {
    if (this.messageUiHideTimer) { clearTimeout(this.messageUiHideTimer); this.messageUiHideTimer = null; }
  }

  private startLongPress(messageId: number): void {
    this.cancelLongPress();
    this.longPressTimer = setTimeout(() => {
      this.activeMessageId = messageId;
      this.cancelTap = true;
      this.vibrateLight();
    }, 350);
  }

  private cancelLongPress(): void {
    if (this.longPressTimer) { clearTimeout(this.longPressTimer); this.longPressTimer = null; }
  }

  private resetSwipe(): void { this.swipeMessageId = null; this.swipeTranslateX = 0; }

  private resetGestureState(): void {
    this.gesturePointerId = null;
    this.gestureMessageId = null;
    this.isSwiping = false;
    this.cancelTap = false;
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.messageScroller?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
        this.isNearBottom = true;
        this.showScrollButton = false;
        this.newMessagesWhileScrolled = 0;
      }
    }, 60);
  }

  // ── Day helpers ───────────────────────────────────────────────────────────
  private dayKey(value: string): string | null {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }

  private formatDayLabel(value: string): string {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const diff = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    if (diff < 7) return d.toLocaleDateString([], { weekday: 'long' });
    return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  }

  private formatLastSeen(value: string): string {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'recently';
    const diff = Math.floor((Date.now() - d.getTime()) / 60000);
    if (diff < 1) return 'just now';
    if (diff < 60) return `${diff}m ago`;
    if (diff < 1440) return `${Math.floor(diff / 60)}h ago`;
    return d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }

  // ── Attachment helpers ────────────────────────────────────────────────────
  private resolveAttachmentPreviewType(message: ChatMessage): MediaPreviewKind {
    return previewKindFor(message.attachmentContentType, message.attachmentFileName);
  }

  private isPreviewSupported(message: ChatMessage): boolean {
    return this.attachmentPreviewKind(message) !== null;
  }

  private downloadBlob(blob: Blob, fileName: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fileName; a.click();
    URL.revokeObjectURL(url);
  }

  private normalizeAttachmentBlob(blob: Blob, message: ChatMessage): Blob {
    const type = this.resolveAttachmentMimeType(message);
    if (!type || blob.type === type) return blob;
    return new Blob([blob], { type });
  }

  private resolveAttachmentMimeType(message: ChatMessage): string {
    const ct = (message.attachmentContentType || '').trim().toLowerCase();
    if (ct) return ct;
    const fn = (message.attachmentFileName || '').toLowerCase();
    if (fn.endsWith('.pdf')) return 'application/pdf';
    if (/\.png$/.test(fn)) return 'image/png';
    if (/\.jpe?g$/.test(fn)) return 'image/jpeg';
    if (fn.endsWith('.webp')) return 'image/webp';
    if (fn.endsWith('.gif')) return 'image/gif';
    return 'application/octet-stream';
  }

  private clearAttachmentPreviewState(close = true): void {
    if (this.attachmentPreviewUrl) URL.revokeObjectURL(this.attachmentPreviewUrl);
    this.attachmentPreviewUrl = null;
    this.attachmentPreviewSafeUrl = null;
    this.attachmentPreviewType = null;
    this.attachmentPreviewLoading = false;
    this.attachmentPreviewName = '';
    if (close) this.attachmentPreviewOpen = false;
  }

  private loadReactionsForMessages(messages: ChatMessage[]): void {
    messages.forEach((m) => {
      this.chat.listMessageReactions(m.messageId)
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe((reactions) => {
            this.messageReactions = { ...this.messageReactions, [m.messageId]: reactions };
          });
    });
  }
}
