import { CommonModule } from '@angular/common';
import { Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import { isAdminUser } from '../../services/adminService.js';
import { fetchM3uPlaylist, getProxyUrl, importM3uText } from '../../services/playlistService.js';
import { groupEpisodesBySeason, groupMovieItems, groupSeriesShows } from '../../services/seriesService.js';
import { extractXtreamCredentialsFromUrl, fetchXtreamMovieInfo, fetchXtreamPlaylist, fetchXtreamSeriesEpisodes, testXtreamConnection } from '../../services/xtreamService.js';
import { AuthService } from './auth.service';
import { UserDataStore } from './user-data.store';

const ROW_HEIGHT = 54;
const OVERSCAN_ROWS = 10;
type PlayerPanel = 'none' | 'info' | 'subtitles' | 'audio' | 'cast' | 'settings';
type PlayerAspectRatio = 'contain' | 'cover' | 'fill';

function sortByTitle(items: any[]) {
  return [...items].sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }));
}

function uniqueById(items: any[]) {
  return Array.from(new Map(items.map((item) => [item.id, item])).values());
}

function getArtwork(item: any) {
  return item?.customCoverUrl || item?.coverUrl || item?.posterUrl || item?.logoUrl || item?.imageUrl || item?.thumbnailUrl || '';
}

function getDisplayTitle(item: any) {
  return String(item?.title || item?.name || item?.episodeTitle || 'Untitled').trim() || 'Untitled';
}

function getTitleFamilyKey(item: any) {
  return getDisplayTitle(item)
    .toLowerCase()
    .replace(/^\s*[a-z]{2,6}\s*\|\s*/i, '')
    .replace(/^\s*(?:netflix|hbo(?:\s+max)?|disney\+?|prime(?:\s+video)?|amazon|apple\s+tv\+?|paramount\+?|hulu|max)\s*(?:\||:|-)\s*/i, '')
    .replace(/\b(?:s\d{1,2}e\d{1,2}|season\s+\d+|episode\s+\d+|4k|uhd|fhd|hd|sd|cam|ts)\b/gi, '')
    .replace(/\b(?:19|20)\d{2}\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCategory(value: string) {
  return String(value || '').replace(/^#+|#+$/g, '').replace(/\s+/g, ' ').trim();
}

function getCategoryName(item: any, activeSection: string) {
  const metadata = item?.metadata || {};
  const sourceMetadata = item?.sourceItem?.metadata || {};
  const candidates = [
    metadata.groupTitle,
    sourceMetadata.groupTitle,
    metadata.genre,
    sourceMetadata.genre,
    item?.genre,
    item?.groupTitle,
    item?.subtitle,
    item?.category,
  ];
  const category = candidates.map(normalizeCategory).find(Boolean);
  if (category && !/^series$/i.test(category) && !/^movies?$/i.test(category) && !/^live tv$/i.test(category)) return category;
  if (activeSection === 'live') return 'All channels';
  if (activeSection === 'movie') return 'Movies';
  return 'Series';
}

function isUnfinishedProgress(item: any) {
  if (!['movie', 'series'].includes(item?.type)) return false;
  const progress = Number(item.progressSeconds) || 0;
  const duration = Number(item.durationSeconds) || 0;
  if (progress < 10) return false;
  return !duration || progress < Math.max(10, duration - 60);
}

function getStreamFormatFromUrl(url: string) {
  try {
    const output = new URL(url).searchParams.get('output')?.toLowerCase() || '';
    return output === 'm3u8' ? 'm3u8' : 'ts';
  } catch {
    return 'ts';
  }
}

function normalizeM3uUrl(value: string) {
  const trimmedValue = String(value || '').trim();
  if (!trimmedValue) return '';
  if (/^https?:\/\//i.test(trimmedValue)) return trimmedValue;
  return `http://${trimmedValue}`;
}

function getNexoraBridge() {
  return (globalThis.window as any)?.nexora;
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '00:00';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function isHlsUrl(url = '') {
  return /\.m3u8(?:$|[?#&])/i.test(decodeURIComponent(url)) || /(?:^|[?&])output=m3u8(?:$|&)/i.test(url);
}

function isMpegTsUrl(url = '') {
  const decoded = decodeURIComponent(url);
  return /\.(?:ts|mpegts|m2ts)(?:$|[?#&])/i.test(decoded) || /\/live\/[^?#]+(?:$|[?#&])/i.test(decoded);
}

function getUrlExtension(url = '') {
  try {
    const extension = new URL(url).pathname.match(/\.([a-z0-9]+)$/i)?.[1] || '';
    return extension.toLowerCase();
  } catch {
    return (url.match(/\.([a-z0-9]+)(?:$|[?#&])/i)?.[1] || '').toLowerCase();
  }
}

function getStreamKind(media: any, url = '') {
  const extension = getUrlExtension(url || media?.streamUrl || '');
  const metadata = media?.metadata || {};
  if (isHlsUrl(url)) return 'hls';
  if (isMpegTsUrl(url)) return 'mpeg-ts';
  if (extension === 'mp4') return 'mp4';
  if (extension === 'mkv') return 'mkv';
  if (extension === 'avi') return 'avi';
  if (metadata.xtreamType === 'live') return 'xtream-live';
  if (metadata.xtreamType === 'movie') return 'xtream-movie';
  if (metadata.xtreamType === 'seriesEpisode') return 'xtream-series';
  return extension || 'unknown';
}

function withStreamExtension(sourceUrl: string, extension: string) {
  try {
    const parsed = new URL(sourceUrl);
    parsed.pathname = parsed.pathname.replace(/\.[a-z0-9]+$/i, '');
    parsed.pathname = `${parsed.pathname}.${extension}`;
    return parsed.toString();
  } catch {
    if (/\.[a-z0-9]+(?=$|[?#&])/i.test(sourceUrl)) {
      return sourceUrl.replace(/\.[a-z0-9]+(?=$|[?#&])/i, `.${extension}`);
    }
    return `${sourceUrl}.${extension}`;
  }
}

function uniqueStrings(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function getPlaybackCandidates(media: any, sourceUrl: string) {
  const metadata = media?.metadata || {};
  if (media?.type === 'live' || metadata.xtreamType === 'live') {
    const hlsUrl = withStreamExtension(sourceUrl, 'm3u8');
    const tsUrl = withStreamExtension(sourceUrl, 'ts');
    return isHlsUrl(sourceUrl)
      ? uniqueStrings([sourceUrl, tsUrl])
      : uniqueStrings([hlsUrl, sourceUrl, tsUrl]);
  }

  if (media?.type === 'movie' || media?.type === 'series' || metadata.xtreamType === 'movie' || metadata.xtreamType === 'seriesEpisode') {
    const extension = getUrlExtension(sourceUrl) || metadata.extension || 'mp4';
    const variants = [extension, 'mp4', 'mkv', 'avi'].map((item) => String(item || '').toLowerCase());
    return uniqueStrings(variants.map((extensionCandidate) => withStreamExtension(sourceUrl, extensionCandidate)));
  }

  return [sourceUrl];
}

function isNativeCompatibleCandidate(media: any, url: string) {
  const kind = getStreamKind(media, url);
  return kind === 'hls' || kind === 'mp4';
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
})
export class AppComponent implements OnInit, OnDestroy {
  readonly auth = inject(AuthService);
  readonly userData = inject(UserDataStore);
  readonly zone = inject(NgZone);

  @ViewChild('playerVideo') playerVideo?: ElementRef<HTMLVideoElement>;

  readonly splashComplete = signal(false);
  readonly activeSection = signal('home');
  readonly activeMedia = signal<any | null>(null);
  readonly selectedSeries = signal<any | null>(null);
  readonly selectedCatalogDetail = signal<any | null>(null);
  readonly query = signal('');
  readonly selectedCategory = signal('all');
  readonly selectedItem = signal<any | null>(null);
  readonly selectedSeriesSeason = signal(1);
  readonly selectedDetailSeason = signal(1);
  readonly catalogViewMode = signal<'cover' | 'list'>('cover');
  readonly listScrollTop = signal(0);
  readonly listViewportHeight = signal(620);
  readonly showAccountModal = signal(false);
  readonly showSubscriptionModal = signal(false);
  readonly showDownloadPaywall = signal(false);
  readonly showPurchasePlaceholder = signal(false);
  readonly selectedPlanId = signal('annual');
  readonly collapsedSidebarGroups = signal<Record<string, boolean>>({});
  readonly expandedSeriesLanguageSelectors = signal<Record<string, boolean>>({});

  loginMode = 'login';
  email = '';
  password = '';
  rememberMe = false;
  showPassword = false;
  showDisclaimer = true;
  authError = '';
  authBusy = false;

  sourceTab = 'url';
  m3uUrl = '';
  textName = 'Pasted M3U';
  m3uText = '';
  sourceStatus = '';
  busyMode = '';
  reloadingId = '';
  xtream: any = { name: '', serverUrl: '', username: '', password: '', streamFormat: 'ts' };
  subscriptionStatus = '';
  subscriptionBusy = false;
  purchasePlaceholderPlan: any | null = null;
  downloadStatus = '';
  downloadProgress: number | null = null;
  downloadBusy = false;
  pendingDownloadItem: any | null = null;
  readonly subscriptionPlans = [
    {
      id: 'weekly',
      name: 'Premium Weekly',
      price: '4.99 EUR',
      cadence: 'per week',
      note: '',
      badge: '',
      features: ['Full premium access', 'Offline downloads', 'Cancel anytime'],
    },
    {
      id: 'monthly',
      name: 'Premium Monthly',
      price: '9.99 EUR',
      cadence: 'per month',
      note: '',
      badge: '',
      features: ['Offline downloads', 'Premium tools', 'Local library convenience features'],
    },
    {
      id: 'annual',
      name: 'Premium Annual',
      price: '69.99 EUR',
      cadence: 'per year',
      note: 'Only 5.83 EUR/month — save 42%',
      badge: 'Most Popular',
      features: ['Best value for one account', 'Offline downloads', 'Storage management tools'],
    },
  ];
  readonly freeFeatures = ['Core IPTV player', 'Live TV, movies, and series browsing', 'One active playlist/provider', 'Local favorites and watch history'];
  readonly plusFeatures = ['Offline movie and episode downloads', 'Multiple playlist/provider management', 'EPG and provider refresh tools', 'Advanced player controls and fallback engines', 'Backup/sync-ready profile data', 'Priority feature updates'];

  playerStatus = '';
  playerError = '';
  playerTime = 0;
  playerDuration = 0;
  playerPaused = true;
  playerMuted = false;
  playerVolume = 1;
  playerEngine: 'native' | 'mpv' | 'external' = 'native';
  playerControlsVisible = true;
  readonly playerPanel = signal<PlayerPanel>('none');
  playerPlaybackSpeed = 1;
  playerAspectRatio: PlayerAspectRatio = 'contain';
  playerIssueStatus = '';
  playbackCandidates: string[] = [];
  playbackCandidateIndex = 0;
  playbackLoadId = 0;
  vlcFallbackTried = false;
  playbackUnsubscribe: (() => void) | null = null;
  downloadUnsubscribe: (() => void) | null = null;
  hlsPlayer: Hls | null = null;
  mpegTsPlayer: any = null;
  lastProgressSave = 0;
  private playerHideTimer: ReturnType<typeof window.setTimeout> | null = null;
  private introAudioStarted = false;
  private readonly movieInfoCache = new Map<string, any>();
  private readonly seriesEpisodeCache = new Map<string, any[]>();

  readonly importedItems = computed(() => uniqueById((this.userData.data().playlists || []).flatMap((playlist: any) => playlist.items || [])));
  readonly liveItems = computed(() => sortByTitle(this.importedItems().filter((item: any) => item.type === 'live')));
  readonly movieItems = computed(() => groupMovieItems(this.importedItems().filter((item: any) => item.type === 'movie')));
  readonly seriesShows = computed(() => groupSeriesShows(this.importedItems().filter((item: any) => item.type === 'series')));
  readonly continueWatching = computed(() => (this.userData.data().history || []).filter(isUnfinishedProgress).slice(0, 24));
  readonly favorites = computed(() => {
    const groupedCatalog = [...this.movieItems(), ...this.seriesShows()];
    const currentItems = new Map([...this.liveItems(), ...groupedCatalog].map((item: any) => [item.id, item]));
    const groupedByFamily = new Map(groupedCatalog.map((item: any) => [`${item.type}:${getTitleFamilyKey(item)}`, item]));
    const seen = new Set<string>();
    return (this.userData.data().favorites || []).reduce((items: any[], favorite: any) => {
      const familyKey = ['movie', 'series'].includes(favorite?.type) ? `${favorite.type}:${getTitleFamilyKey(favorite)}` : '';
      const resolved = currentItems.get(favorite.id) || groupedByFamily.get(familyKey) || favorite;
      if (!resolved?.id || seen.has(resolved.id)) return items;
      seen.add(resolved.id);
      items.push(resolved);
      return items;
    }, []);
  });
  readonly activeItems = computed(() => {
    if (this.activeSection() === 'movie') return this.movieItems();
    if (this.activeSection() === 'series') return this.seriesShows();
    if (this.activeSection() === 'favorites') return this.favorites();
    if (this.activeSection() === 'epg') return this.liveItems();
    return this.liveItems();
  });
  readonly counts = computed(() => ({
    home: this.continueWatching().length,
    live: this.liveItems().length,
    epg: this.liveItems().length,
    movie: this.movieItems().length,
    series: this.seriesShows().length,
    favorites: this.favorites().length,
    playlists: (this.userData.data().playlists || []).length,
    admin: isAdminUser(this.auth.user()) ? 1 : 0,
  }));
  readonly categoryGroups = computed(() => {
    const groups = new Map<string, any[]>();
    for (const item of this.activeItems()) {
      const category = getCategoryName(item, this.activeSection());
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category)?.push(item);
    }
    return Array.from(groups.entries())
      .map(([name, items]) => ({ id: name, name, count: items.length, items: sortByTitle(items) }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  });
  readonly rowHeight = ROW_HEIGHT;
  readonly selectedGroup = computed(() => {
    if (this.selectedCategory() === 'all') {
      return {
        id: 'all',
        name: `All ${this.sectionTitle}`,
        items: this.activeItems(),
        count: this.activeItems().length,
      };
    }
    return this.categoryGroups().find((item) => item.id === this.selectedCategory()) || {
      id: 'all',
      name: `All ${this.sectionTitle}`,
      items: this.activeItems(),
      count: this.activeItems().length,
    };
  });
  readonly filteredItems = computed(() => {
    const group = this.selectedGroup().items || [];
    const needle = this.query().trim().toLowerCase();
    const items = needle
      ? group.filter((item: any) => [
        getDisplayTitle(item),
        item.subtitle,
        item.category,
        item.seriesTitle,
        item.metadata?.groupTitle,
        item.metadata?.genre,
        item.sourceItem?.metadata?.groupTitle,
      ].filter(Boolean).join(' ').toLowerCase().includes(needle))
      : group;
    return sortByTitle(items);
  });
  readonly virtualRows = computed(() => {
    const viewportHeight = this.listViewportHeight() || 620;
    const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT);
    const startIndex = Math.max(0, Math.floor(this.listScrollTop() / ROW_HEIGHT) - OVERSCAN_ROWS);
    const endIndex = Math.min(this.filteredItems().length, startIndex + visibleCount + OVERSCAN_ROWS * 2);
    return {
      startIndex,
      totalHeight: this.filteredItems().length * ROW_HEIGHT,
      rows: this.filteredItems().slice(startIndex, endIndex).map((item: any, offset: number) => ({
        item,
        index: startIndex + offset,
      })),
    };
  });
  readonly featuredItem = computed(() => (
    this.continueWatching().find((item: any) => getArtwork(item))
    || this.movieItems().find((item: any) => getArtwork(item))
    || this.seriesShows().find((item: any) => getArtwork(item))
    || this.importedItems()[0]
    || null
  ));
  readonly recentlyAdded = computed(() => [...this.movieItems(), ...this.seriesShows(), ...this.liveItems()].slice(-24).reverse());
  readonly categoryChips = computed(() => this.categoryGroups().slice(0, 8));
  readonly visiblePosterItems = computed(() => this.filteredItems().slice(0, this.activeSection() === 'movie' ? 84 : 72));
  readonly catalogBrowseItems = computed(() => {
    const selectedCategory = this.selectedCategory();
    const baseItems = selectedCategory === 'all'
      ? this.activeItems()
      : this.categoryGroups().find((group) => group.id === selectedCategory)?.items || [];
    const needle = this.query().trim().toLowerCase();
    if (!needle) return baseItems;
    return baseItems.filter((item: any) => [
      getDisplayTitle(item),
      item.subtitle,
      item.category,
      item.seriesTitle,
      item.metadata?.groupTitle,
      item.metadata?.genre,
      item.sourceItem?.metadata?.groupTitle,
    ].filter(Boolean).join(' ').toLowerCase().includes(needle));
  });
  readonly catalogHeroItem = computed(() => this.pickCatalogHero(this.catalogBrowseItems()));
  readonly catalogCoverRows = computed(() => {
    const items = this.catalogBrowseItems();
    const withArtwork = this.takeCatalogItems(items, 18, true);
    const rows = [
      {
        id: 'recommended',
        title: 'Recommended',
        subtitle: 'Handpicked from your provider.',
        items: withArtwork.length >= 6 ? withArtwork : this.takeCatalogItems(items, 18),
      },
      {
        id: 'popular',
        title: 'Popular',
        subtitle: "What's trending now.",
        items: this.takeCatalogItems(items, 18),
      },
      {
        id: 'recent',
        title: 'Recently Added',
        subtitle: 'Check the latest content.',
        items: this.takeRecentCatalogItems(items, 18),
      },
    ];
    return rows.filter((row) => row.items.length);
  });
  readonly epgChannels = computed(() => {
    const needle = this.query().trim().toLowerCase();
    const channels = needle
      ? this.liveItems().filter((item: any) => [
        getDisplayTitle(item),
        item.subtitle,
        item.category,
        item.metadata?.groupTitle,
        item.metadata?.tvgName,
      ].filter(Boolean).join(' ').toLowerCase().includes(needle))
      : this.liveItems();
    return channels.slice(0, 18);
  });
  readonly catalogDetailVersions = computed(() => this.catalogVersions(this.selectedCatalogDetail()));

  constructor() {
    effect(() => {
      document.documentElement.classList.toggle('light-mode', this.userData.data().settings?.theme === 'light');
    });
  }

  async ngOnInit() {
    this.email = this.auth.rememberedEmail;
    this.rememberMe = Boolean(this.email);
    this.playIntroAudio();
    await Promise.all([this.auth.init(), this.userData.init()]);
    const bridge = getNexoraBridge();
    if (bridge?.onPlaybackEvent) {
      this.playbackUnsubscribe = bridge.onPlaybackEvent((event: any) => {
        this.zone.run(() => this.handleMpvEvent(event));
      });
    }
    if (bridge?.onDownloadProgress) {
      this.downloadUnsubscribe = bridge.onDownloadProgress((event: any) => {
        this.zone.run(() => this.handleDownloadProgress(event));
      });
    }
    window.setTimeout(() => this.splashComplete.set(true), 4700);
  }

  ngOnDestroy() {
    this.playbackUnsubscribe?.();
    this.downloadUnsubscribe?.();
    if (this.playerHideTimer) window.clearTimeout(this.playerHideTimer);
    this.destroyPlayer();
  }

  get booting() {
    return !this.splashComplete() || this.auth.loading() || this.userData.loading();
  }

  get user() {
    return this.auth.user();
  }

  playIntroAudio() {
    if (this.introAudioStarted || typeof window === 'undefined') return;
    this.introAudioStarted = true;
    try {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContextClass) return;
      const context = new AudioContextClass();
      void context.resume?.().catch(() => {});
      const start = context.currentTime;
      const master = context.createGain();
      master.gain.setValueAtTime(0.0001, start);
      master.gain.exponentialRampToValueAtTime(0.035, start + 0.65);
      master.gain.linearRampToValueAtTime(0.055, start + 3.35);
      master.gain.exponentialRampToValueAtTime(0.0001, start + 5.45);
      master.connect(context.destination);

      const tone = (type: OscillatorType, frequency: number, endFrequency: number, delay: number, duration: number, peakGain: number) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, start + delay);
        oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + delay + duration);
        gain.gain.setValueAtTime(0.0001, start + delay);
        gain.gain.exponentialRampToValueAtTime(peakGain, start + delay + duration * 0.28);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + delay + duration);
        oscillator.connect(gain);
        gain.connect(master);
        oscillator.start(start + delay);
        oscillator.stop(start + delay + duration + 0.05);
      };

      tone('sine', 48, 72, 0.08, 5.05, 0.34);
      tone('triangle', 164, 246, 0.85, 2.8, 0.08);
      tone('sine', 330, 740, 2.35, 1.45, 0.045);
      tone('triangle', 92, 42, 3.25, 0.62, 0.18);
      tone('sine', 880, 1320, 4.32, 0.92, 0.025);
      window.setTimeout(() => void context.close?.().catch(() => {}), 6200);
    } catch {
      // Intro audio is decorative; visual boot should never depend on audio playback.
    }
  }

  get playlists() {
    return this.userData.data().playlists || [];
  }

  get sectionTitle() {
    const map: any = { home: 'Home', live: 'Live TV', epg: 'TV Guide', movie: 'Movies', series: 'Series', favorites: 'Favorites', playlists: 'Playlists', admin: 'Admin', settings: 'Profile' };
    return map[this.activeSection()] || 'Live TV';
  }

  selectSection(section: string) {
    this.activeSection.set(section);
    this.selectedCategory.set('all');
    this.selectedItem.set(null);
    this.selectedCatalogDetail.set(null);
    this.query.set('');
    if (section === 'movie' || section === 'series') this.catalogViewMode.set('cover');
    this.resetListPosition();
  }

  startProviderOnboarding(tab: 'xtream' | 'url' | 'file') {
    this.auth.continueAsLocalProfile();
    this.sourceTab = tab;
    this.activeSection.set('playlists');
    this.selectedCategory.set('all');
    this.selectedItem.set(null);
    this.query.set('');
    this.sourceStatus = tab === 'xtream'
      ? 'Enter your Xtream Codes API details to connect your provider.'
      : tab === 'url'
        ? 'Paste your M3U playlist URL to connect your provider.'
        : 'Choose a playlist file or paste M3U text to connect your provider.';
    this.resetListPosition();
  }

  async submitAuth() {
    this.authBusy = true;
    this.authError = '';
    try {
      if (this.loginMode === 'login') {
        await this.auth.signIn(this.email, this.password, this.rememberMe);
      } else {
        await this.auth.signUp(this.email, this.password, this.rememberMe);
      }
    } catch (error: any) {
      this.authError = error.message;
    } finally {
      this.authBusy = false;
    }
  }

  updateXtreamField(field: string, value: string) {
    const detected = field === 'serverUrl' ? extractXtreamCredentialsFromUrl(value) : null;
    if (detected && !this.xtream.username && !this.xtream.password) {
      this.xtream = { ...this.xtream, ...detected, name: this.xtream.name || this.defaultProviderName(detected.serverUrl) };
      return;
    }
    this.xtream = { ...this.xtream, [field]: value };
  }

  defaultProviderName(serverUrl: string) {
    try {
      return new URL(/^https?:\/\//i.test(serverUrl) ? serverUrl : `http://${serverUrl}`).hostname || 'Xtream Provider';
    } catch {
      return 'Xtream Provider';
    }
  }

  async importM3u() {
    const normalizedUrl = normalizeM3uUrl(this.m3uUrl);
    if (!normalizedUrl) {
      this.sourceStatus = 'Paste your M3U playlist URL first.';
      return;
    }
    this.busyMode = 'url';
    this.sourceStatus = 'Loading playlist...';
    try {
      const playlistName = new URL(normalizedUrl).hostname || 'M3U Playlist';
      const xtreamCredentials = extractXtreamCredentialsFromUrl(normalizedUrl);
      if (xtreamCredentials) {
        const xtreamImport = { ...xtreamCredentials, streamFormat: getStreamFormatFromUrl(normalizedUrl) };
        this.sourceStatus = 'Detected Xtream playlist URL. Loading provider catalog like IPTVnator...';
        const items = await fetchXtreamPlaylist(xtreamImport, playlistName);
        this.userData.addPlaylist({
          name: playlistName,
          sourceType: 'xtream',
          sourceUrl: normalizedUrl,
          xtream: xtreamImport,
          autoUpdate: false,
          itemCount: items.length,
          items,
          accountInfo: (items as any).importInfo?.account || null,
        });
        this.m3uUrl = '';
        this.sourceStatus = `Imported ${items.length} Xtream entries.`;
        return;
      }

      const items = await fetchM3uPlaylist(normalizedUrl, playlistName);
      this.userData.addPlaylist({ name: playlistName, sourceType: 'm3u-url', sourceUrl: normalizedUrl, autoUpdate: false, itemCount: items.length, items });
      this.m3uUrl = '';
      this.sourceStatus = `Imported ${items.length} M3U entries.`;
    } catch (error: any) {
      this.sourceStatus = error.message;
    } finally {
      this.busyMode = '';
    }
  }

  async importText() {
    if (!this.m3uText.trim()) {
      this.sourceStatus = 'Paste M3U text first.';
      return;
    }
    this.busyMode = 'text';
    try {
      const playlistName = this.textName.trim() || 'Pasted M3U';
      const items = await importM3uText(this.m3uText, playlistName);
      this.userData.addPlaylist({ name: playlistName, sourceType: 'm3u-text', autoUpdate: false, itemCount: items.length, items });
      this.m3uText = '';
      this.sourceStatus = `Imported ${items.length} entries from pasted M3U text.`;
    } catch (error: any) {
      this.sourceStatus = error.message;
    } finally {
      this.busyMode = '';
    }
  }

  async importFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.busyMode = 'file';
    try {
      const sourceText = await file.text();
      const playlistName = file.name.replace(/\.(m3u8?|txt)$/i, '') || 'M3U File';
      const items = await importM3uText(sourceText, playlistName);
      this.userData.addPlaylist({ name: playlistName, sourceType: 'm3u-file', fileName: file.name, autoUpdate: false, itemCount: items.length, items });
      this.sourceStatus = `Imported ${items.length} entries from ${file.name}.`;
    } catch (error: any) {
      this.sourceStatus = error.message;
    } finally {
      this.busyMode = '';
    }
  }

  async testXtream() {
    this.busyMode = 'xtream-test';
    try {
      const result = await testXtreamConnection(this.xtream);
      const expires = result.expiresAt ? ` Expires ${new Date(result.expiresAt).toLocaleDateString()}.` : '';
      this.sourceStatus = `Xtream status: ${result.status}.${expires}`;
    } catch (error: any) {
      this.sourceStatus = error.message;
    } finally {
      this.busyMode = '';
    }
  }

  async importXtream() {
    this.busyMode = 'xtream';
    try {
      const playlistName = this.xtream.name.trim() || this.defaultProviderName(this.xtream.serverUrl);
      const items = await fetchXtreamPlaylist(this.xtream, playlistName);
      this.userData.addPlaylist({
        name: playlistName,
        sourceType: 'xtream',
        sourceUrl: this.xtream.serverUrl,
        xtream: { serverUrl: this.xtream.serverUrl, username: this.xtream.username, password: this.xtream.password, streamFormat: this.xtream.streamFormat || 'ts' },
        autoUpdate: false,
        itemCount: items.length,
        items,
        accountInfo: (items as any).importInfo?.account || null,
      });
      this.xtream = { name: '', serverUrl: '', username: '', password: '', streamFormat: 'ts' };
      this.sourceStatus = `Imported ${items.length} Xtream entries.`;
    } catch (error: any) {
      this.sourceStatus = error.message;
    } finally {
      this.busyMode = '';
    }
  }

  async reloadPlaylist(playlist: any) {
    this.reloadingId = playlist.id;
    this.sourceStatus = `Reloading ${playlist.name}...`;
    try {
      let items: any[] = [];
      if (playlist.sourceType === 'xtream') {
        items = await fetchXtreamPlaylist(playlist.xtream || { serverUrl: playlist.sourceUrl }, playlist.name);
      } else if (playlist.sourceUrl) {
        const xtreamCredentials = extractXtreamCredentialsFromUrl(playlist.sourceUrl);
        if (xtreamCredentials) {
          items = await fetchXtreamPlaylist({ ...xtreamCredentials, streamFormat: playlist.xtream?.streamFormat || getStreamFormatFromUrl(playlist.sourceUrl) }, playlist.name);
          playlist = { ...playlist, sourceType: 'xtream', xtream: { ...xtreamCredentials, streamFormat: getStreamFormatFromUrl(playlist.sourceUrl) } };
        } else {
          items = await fetchM3uPlaylist(playlist.sourceUrl, playlist.name);
        }
      }
      this.userData.updatePlaylist({ ...playlist, items, itemCount: items.length, updatedAt: new Date().toISOString() });
      this.sourceStatus = `Reloaded ${playlist.name}. Imported ${items.length} entries.`;
    } catch (error: any) {
      this.sourceStatus = error.message;
    } finally {
      this.reloadingId = '';
    }
  }

  toggleTheme() {
    const theme = this.userData.data().settings?.theme === 'light' ? 'dark' : 'light';
    this.userData.updateSettings({ theme });
  }

  isSidebarGroupCollapsed(groupId: string) {
    return Boolean(this.collapsedSidebarGroups()[groupId]);
  }

  toggleSidebarGroup(groupId: string) {
    const currentGroups = this.collapsedSidebarGroups();
    this.collapsedSidebarGroups.set({
      ...currentGroups,
      [groupId]: !currentGroups[groupId],
    });
  }

  openAccountModal() {
    this.showAccountModal.set(true);
  }

  openSubscriptionModal() {
    this.subscriptionStatus = '';
    this.subscriptionBusy = false;
    this.showPurchasePlaceholder.set(false);
    this.showAccountModal.set(false);
    this.showSubscriptionModal.set(true);
  }

  handleSubscribe() {
    const selectedPlan = this.subscriptionPlans.find((plan) => plan.id === this.selectedPlanId());
    this.purchasePlaceholderPlan = selectedPlan || null;
    this.subscriptionBusy = true;
    this.subscriptionStatus = 'Preparing secure purchase flow...';
    window.setTimeout(() => {
      this.subscriptionBusy = false;
      this.subscriptionStatus = '';
      this.showPurchasePlaceholder.set(true);
    }, 520);
  }

  hasActivePackage() {
    const settings = this.userData.data().settings || {};
    return settings.nexoraPlusEntitlement === 'active' || settings.plusActive === true;
  }

  closeSubscriptionModal() {
    this.subscriptionBusy = false;
    this.showPurchasePlaceholder.set(false);
    this.showSubscriptionModal.set(false);
  }

  openDownloadPaywall(item: any) {
    this.pendingDownloadItem = item;
    this.downloadStatus = '';
    this.showDownloadPaywall.set(true);
  }

  viewPackagesForDownload() {
    this.showDownloadPaywall.set(false);
    this.openSubscriptionModal();
  }

  closeDownloadPaywall() {
    this.pendingDownloadItem = null;
    this.showDownloadPaywall.set(false);
  }

  selectCategory(category: string) {
    this.selectedCategory.set(category);
    this.selectedItem.set(null);
    this.selectedSeriesSeason.set(1);
    this.selectedDetailSeason.set(1);
    this.resetListPosition();
  }

  selectItem(item: any) {
    this.selectedItem.set(item);
    this.selectedSeriesSeason.set(1);
  }

  setCatalogViewMode(mode: 'cover' | 'list') {
    this.catalogViewMode.set(mode);
    this.resetListPosition();
  }

  openCatalogCategory(category: string) {
    this.selectCategory(category);
    this.catalogViewMode.set('cover');
  }

  resetCatalogCategory() {
    this.selectCategory('all');
    this.catalogViewMode.set('cover');
  }

  catalogPageTitle() {
    return this.activeSection() === 'series' ? 'TV Shows' : 'Movies';
  }

  catalogPageKicker() {
    return this.activeSection() === 'series' ? 'TV Series' : 'Movies';
  }

  catalogPrimaryLabel(item: any) {
    if (!item) return 'View Details';
    if (item.type === 'series' && !item.streamUrl) return 'Start Season 1';
    return 'Watch Now';
  }

  catalogItemMeta(item: any) {
    if (!item) return '';
    if (item.type === 'series' && !item.streamUrl) {
      const seasons = item.episodes?.length ? this.groupedSeasons(item).length : Number(item.seasons || item.metadata?.seasonCount || 0);
      const fallback = seasons || 1;
      return `${fallback} season${fallback === 1 ? '' : 's'}`;
    }
    return this.posterSubtitle(item);
  }

  pickCatalogHero(items: any[]) {
    return items.find((item: any) => this.backdropArtwork(item) || getArtwork(item)) || items[0] || null;
  }

  takeCatalogItems(items: any[], limit: number, requireArtwork = false) {
    const result: any[] = [];
    for (const item of items) {
      if (requireArtwork && !getArtwork(item)) continue;
      result.push(item);
      if (result.length >= limit) break;
    }
    return result;
  }

  takeRecentCatalogItems(items: any[], limit: number) {
    const result: any[] = [];
    for (let index = items.length - 1; index >= 0 && result.length < limit; index -= 1) {
      result.push(items[index]);
    }
    return result;
  }

  onQueryChange(value: string) {
    this.query.set(value);
    this.selectedItem.set(null);
    this.resetListPosition();
  }

  onGlobalSearch(value: string) {
    const nextValue = String(value || '');
    this.query.set(nextValue);
    this.selectedItem.set(null);
    if (nextValue.trim() && ['home', 'playlists', 'settings', 'admin'].includes(this.activeSection())) {
      this.activeSection.set('movie');
    }
    this.resetListPosition();
  }

  onListScroll(event: Event) {
    const element = event.currentTarget as HTMLElement;
    this.listScrollTop.set(element.scrollTop);
    this.listViewportHeight.set(element.clientHeight || 620);
  }

  resetListPosition() {
    this.listScrollTop.set(0);
    const listElement = document.querySelector('.ibo-item-list') as HTMLElement | null;
    if (listElement) listElement.scrollTop = 0;
  }

  rowNumber(index: number) {
    return String(index + 1).padStart(4, '0');
  }

  itemTitle(item: any) {
    return getDisplayTitle(item);
  }

  posterSubtitle(item: any) {
    const metadata = item?.metadata || {};
    const year = String(metadata.releaseDate || metadata.added || '').match(/\b(19|20)\d{2}\b/)?.[0] || '';
    const genre = metadata.genre || metadata.groupTitle || item?.category || item?.subtitle || '';
    if (year && genre) return `${year} · ${genre}`;
    return year || genre || (item?.type === 'series' ? `${item?.episodes?.length || 0} episodes` : 'Nexora');
  }

  audioSelectionKey(item: any) {
    return String(item?.id || item?.seriesId || getTitleFamilyKey(item) || '').trim();
  }

  audioSelections() {
    return this.userData.data().settings?.audioSelections || {};
  }

  rememberMediaVersionSelection(item: any, version: any) {
    const key = this.audioSelectionKey(item);
    if (!key || !version?.id) return;
    this.userData.updateSettings({
      audioSelections: {
        ...this.audioSelections(),
        [key]: version.id,
      },
    });
  }

  mediaLanguageVersions(item: any) {
    if (!item) return [];
    const rawVersions = Array.isArray(item.versions) && item.versions.length
      ? item.versions
      : [item.sourceItem || item];
    const seenLanguages = new Set<string>();
    const uniqueVersions = rawVersions
      .map((version: any) => ({
        ...version,
        languageCode: String(version.languageCode || version.metadata?.languageCode || 'ORIGINAL').toUpperCase(),
        languageName: version.languageName || version.metadata?.languageName || 'Original',
      }))
      .filter((version: any) => {
        const languageKey = version.languageCode || version.id;
        if (seenLanguages.has(languageKey)) return false;
        seenLanguages.add(languageKey);
        return true;
      });
    const order = ['ORIGINAL', 'VO', 'EN', 'ENG', 'ALB', 'AL', 'SQ', 'AR', 'ARA', 'MULTI', 'DE', 'GER', 'FR', 'FRE', 'IT', 'ITA', 'ES', 'ESP', 'PT', 'NL', 'TR', 'GR', 'EL', 'RU'];
    return uniqueVersions.sort((a: any, b: any) => {
      const aIndex = order.indexOf(String(a.languageCode || '').toUpperCase());
      const bIndex = order.indexOf(String(b.languageCode || '').toUpperCase());
      const aRank = aIndex >= 0 ? aIndex : order.length;
      const bRank = bIndex >= 0 ? bIndex : order.length;
      if (aRank !== bRank) return aRank - bRank;
      return this.mediaLanguageLabel(a).localeCompare(this.mediaLanguageLabel(b), undefined, { sensitivity: 'base' });
    });
  }

  selectedMediaVersion(item: any) {
    if (!item) return null;
    const versions = this.mediaLanguageVersions(item);
    const rememberedId = this.audioSelections()[this.audioSelectionKey(item)];
    const selectedId = rememberedId || item.selectedVersionId || item.activeVersionId || item.sourceItem?.id;
    return versions.find((version: any) => version.id === selectedId) || versions[0] || item.sourceItem || item;
  }

  mediaLanguageLabel(version: any) {
    const label = version?.languageName || version?.metadata?.languageName || '';
    if (label && label !== 'Original') return label;
    const code = String(version?.languageCode || version?.metadata?.languageCode || '').toUpperCase();
    if (code && code !== 'ORIGINAL') return code;
    return 'Original';
  }

  isMediaLanguageExpanded(item: any) {
    const key = this.audioSelectionKey(item);
    return Boolean(key && this.expandedSeriesLanguageSelectors()[key]);
  }

  visibleMediaLanguageVersions(item: any) {
    const versions = this.mediaLanguageVersions(item);
    return this.isMediaLanguageExpanded(item) ? versions : versions.slice(0, 4);
  }

  toggleMediaLanguageList(item: any) {
    const key = this.audioSelectionKey(item);
    if (!key) return;
    const expanded = this.expandedSeriesLanguageSelectors();
    this.expandedSeriesLanguageSelectors.set({
      ...expanded,
      [key]: !expanded[key],
    });
  }

  seriesLanguageVersions(series: any) {
    return this.mediaLanguageVersions(series);
  }

  selectedSeriesVersion(series: any) {
    return this.selectedMediaVersion(series);
  }

  seriesLanguageLabel(version: any) {
    return this.mediaLanguageLabel(version);
  }

  isSeriesLanguageExpanded(series: any) {
    return this.isMediaLanguageExpanded(series);
  }

  visibleSeriesLanguageVersions(series: any) {
    return this.visibleMediaLanguageVersions(series);
  }

  toggleSeriesLanguageList(series: any) {
    this.toggleMediaLanguageList(series);
  }

  canFetchSeriesEpisodes(series: any, version = this.selectedSeriesVersion(series)) {
    const source = version?.metadata?.xtreamType === 'series' ? version : series;
    return source?.metadata?.xtreamType === 'series';
  }

  seriesEpisodeCacheKey(series: any, version = this.selectedSeriesVersion(series)) {
    return `series:${series?.id || 'unknown'}:version:${version?.id || series?.selectedVersionId || series?.activeVersionId || 'default'}`;
  }

  prepareSeriesDetail(series: any, version = this.selectedSeriesVersion(series), overrides: any = {}) {
    const selectedVersion = version || series?.sourceItem || series;
    const seededEpisodes = selectedVersion?.episodes?.length ? selectedVersion.episodes : series?.episodes || [];
    const languageCode = selectedVersion?.languageCode || selectedVersion?.metadata?.languageCode || series?.languageCode || series?.metadata?.languageCode || 'ORIGINAL';
    const languageName = selectedVersion?.languageName || selectedVersion?.metadata?.languageName || series?.languageName || series?.metadata?.languageName || this.seriesLanguageLabel(selectedVersion);
    return {
      ...series,
      ...overrides,
      title: getDisplayTitle(series),
      seriesTitle: getDisplayTitle(series),
      selectedVersionId: selectedVersion?.id || series?.selectedVersionId || '',
      activeVersionId: selectedVersion?.id || series?.activeVersionId || '',
      languageCode,
      languageName,
      sourceItem: selectedVersion,
      episodes: overrides.episodes ?? seededEpisodes,
      metadata: {
        ...(series?.metadata || {}),
        languageCode,
        languageName,
      },
    };
  }

  buildSeriesFetchTarget(series: any, version = this.selectedSeriesVersion(series)) {
    const source = version?.metadata?.xtreamType === 'series' ? version : series;
    return {
      ...source,
      title: getDisplayTitle(series),
      seriesTitle: getDisplayTitle(series),
      seriesId: series?.id || source?.seriesId,
      logoUrl: getArtwork(series) || getArtwork(source),
      coverUrl: series?.coverUrl || source?.coverUrl || getArtwork(series) || getArtwork(source),
      posterUrl: series?.posterUrl || source?.posterUrl || getArtwork(series) || getArtwork(source),
      metadata: source?.metadata || {},
    };
  }

  async resolveSeriesEpisodes(series: any) {
    if (!series) return series;
    const version = this.selectedSeriesVersion(series);
    const cacheKey = this.seriesEpisodeCacheKey(series, version);
    const cachedEpisodes = this.seriesEpisodeCache.get(cacheKey);
    if (cachedEpisodes) {
      return this.prepareSeriesDetail(series, version, { episodes: cachedEpisodes, loading: false, episodeLoadError: '' });
    }

    const seededEpisodes = version?.episodes?.length ? version.episodes : series?.episodes || [];
    if (seededEpisodes.length) {
      this.seriesEpisodeCache.set(cacheKey, seededEpisodes);
      return this.prepareSeriesDetail(series, version, { episodes: seededEpisodes, loading: false, episodeLoadError: '' });
    }

    if (!this.canFetchSeriesEpisodes(series, version)) {
      return this.prepareSeriesDetail(series, version, { episodes: [], loading: false });
    }

    try {
      const episodes = await fetchXtreamSeriesEpisodes(this.buildSeriesFetchTarget(series, version));
      this.seriesEpisodeCache.set(cacheKey, episodes);
      return this.prepareSeriesDetail(series, version, { episodes, loading: false, episodeLoadError: '' });
    } catch {
      return this.prepareSeriesDetail(series, version, { episodes: [], loading: false, episodeLoadError: 'Episodes could not be loaded for this language/version.' });
    }
  }

  async selectSeriesLanguage(series: any, version: any) {
    if (!series || !version) return;
    this.rememberMediaVersionSelection(series, version);
    this.selectedDetailSeason.set(1);
    const loading = this.canFetchSeriesEpisodes(series, version) && !this.seriesEpisodeCache.has(this.seriesEpisodeCacheKey(series, version)) && !version.episodes?.length;
    const prepared = this.prepareSeriesDetail(series, version, { loading, episodes: version.episodes || [] });
    this.selectedCatalogDetail.set(prepared);
    const resolved = await this.resolveSeriesEpisodes(prepared);
    const current = this.selectedCatalogDetail();
    if (current?.id === resolved?.id && this.seriesEpisodeCacheKey(current) === this.seriesEpisodeCacheKey(resolved)) {
      this.selectedCatalogDetail.set(resolved);
    }
  }

  movieInfoCacheKey(movie: any, version = this.selectedMediaVersion(movie)) {
    return `movie:${movie?.id || 'unknown'}:version:${version?.id || movie?.selectedVersionId || movie?.activeVersionId || 'default'}`;
  }

  prepareMovieDetail(movie: any, version = this.selectedMediaVersion(movie), overrides: any = {}) {
    const selectedVersion = version || movie?.sourceItem || movie;
    const languageCode = selectedVersion?.languageCode || selectedVersion?.metadata?.languageCode || movie?.languageCode || movie?.metadata?.languageCode || 'ORIGINAL';
    const languageName = selectedVersion?.languageName || selectedVersion?.metadata?.languageName || movie?.languageName || movie?.metadata?.languageName || this.mediaLanguageLabel(selectedVersion);
    return {
      ...movie,
      ...overrides,
      id: movie?.id,
      title: getDisplayTitle(movie),
      type: 'movie',
      streamUrl: overrides.streamUrl || selectedVersion?.streamUrl || movie?.streamUrl || '',
      userAgent: overrides.userAgent || selectedVersion?.userAgent || movie?.userAgent || '',
      referer: overrides.referer || selectedVersion?.referer || movie?.referer || '',
      origin: overrides.origin || selectedVersion?.origin || movie?.origin || '',
      logoUrl: overrides.logoUrl || getArtwork(selectedVersion) || getArtwork(movie),
      coverUrl: overrides.coverUrl || getArtwork(selectedVersion) || getArtwork(movie),
      posterUrl: overrides.posterUrl || getArtwork(selectedVersion) || getArtwork(movie),
      selectedVersionId: selectedVersion?.id || movie?.selectedVersionId || '',
      activeVersionId: selectedVersion?.id || movie?.activeVersionId || '',
      languageCode,
      languageName,
      sourceItem: selectedVersion,
      versions: movie?.versions || selectedVersion?.versions || [],
      metadata: {
        ...(selectedVersion?.metadata || {}),
        ...(movie?.metadata || {}),
        ...(overrides.metadata || {}),
        languageCode,
        languageName,
      },
    };
  }

  buildMovieFetchTarget(movie: any, version = this.selectedMediaVersion(movie)) {
    const source = version?.metadata?.xtreamType === 'movie' ? version : movie;
    return {
      ...source,
      id: source?.id || movie?.id,
      title: getDisplayTitle(movie),
      logoUrl: getArtwork(source) || getArtwork(movie),
      coverUrl: source?.coverUrl || movie?.coverUrl || getArtwork(source) || getArtwork(movie),
      posterUrl: source?.posterUrl || movie?.posterUrl || getArtwork(source) || getArtwork(movie),
      metadata: {
        ...(source?.metadata || {}),
        languageCode: source?.languageCode || source?.metadata?.languageCode || movie?.languageCode || movie?.metadata?.languageCode || 'ORIGINAL',
        languageName: source?.languageName || source?.metadata?.languageName || movie?.languageName || movie?.metadata?.languageName || this.mediaLanguageLabel(source),
      },
    };
  }

  async resolveMovieDetail(movie: any) {
    if (!movie) return movie;
    const version = this.selectedMediaVersion(movie);
    const cacheKey = this.movieInfoCacheKey(movie, version);
    const cachedMovie = this.movieInfoCache.get(cacheKey);
    if (cachedMovie) return cachedMovie;

    const prepared = this.prepareMovieDetail(movie, version, { loading: false });
    if (version?.metadata?.xtreamType !== 'movie' && movie?.metadata?.xtreamType !== 'movie') {
      this.movieInfoCache.set(cacheKey, prepared);
      return prepared;
    }

    try {
      const detailedMovie = await fetchXtreamMovieInfo(this.buildMovieFetchTarget(movie, version));
      const hydratedMovie = this.prepareMovieDetail(movie, version, { ...detailedMovie, loading: false, metadataLoadError: '' });
      this.movieInfoCache.set(cacheKey, hydratedMovie);
      return hydratedMovie;
    } catch {
      const fallbackMovie = this.prepareMovieDetail(movie, version, { loading: false, metadataLoadError: 'Movie details could not be loaded from this provider.' });
      this.movieInfoCache.set(cacheKey, fallbackMovie);
      return fallbackMovie;
    }
  }

  async selectMediaLanguage(item: any, version: any) {
    if (!item || !version) return;
    if (item.type === 'series' && !item.streamUrl) {
      await this.selectSeriesLanguage(item, version);
      return;
    }

    this.rememberMediaVersionSelection(item, version);
    const prepared = this.prepareMovieDetail(item, version, { loading: version?.metadata?.xtreamType === 'movie' });
    this.selectedCatalogDetail.set(prepared);
    const resolved = await this.resolveMovieDetail(prepared);
    const current = this.selectedCatalogDetail();
    if (current?.id === resolved?.id && this.movieInfoCacheKey(current) === this.movieInfoCacheKey(resolved)) {
      this.selectedCatalogDetail.set(resolved);
    }
  }

  async hydrateSeriesPreview(series: any) {
    if (!series || series.type !== 'series' || series.episodes?.length) return;
    const version = this.selectedSeriesVersion(series);
    const cacheKey = this.seriesEpisodeCacheKey(series, version);
    if (this.seriesEpisodeCache.has(cacheKey)) {
      this.selectedItem.set(this.prepareSeriesDetail(series, version, { episodes: this.seriesEpisodeCache.get(cacheKey) || [] }));
      return;
    }
    if (!this.canFetchSeriesEpisodes(series, version)) return;
    this.selectedItem.set(this.prepareSeriesDetail(series, version, { loading: true, episodes: [] }));
    const resolved = await this.resolveSeriesEpisodes(series);
    if (this.selectedItem()?.id === series.id) {
      this.selectedItem.set(resolved);
    }
  }

  async hydrateMoviePreview(movie: any) {
    if (!movie || movie.type !== 'movie' || movie.loading) return;
    const version = this.selectedMediaVersion(movie);
    const cacheKey = this.movieInfoCacheKey(movie, version);
    if (this.movieInfoCache.has(cacheKey)) {
      this.selectedItem.set(this.movieInfoCache.get(cacheKey));
      return;
    }
    if (version?.metadata?.xtreamType !== 'movie' && movie.metadata?.xtreamType !== 'movie') return;
    this.selectedItem.set(this.prepareMovieDetail(movie, version, { loading: true }));
    const resolved = await this.resolveMovieDetail(movie);
    if (this.selectedItem()?.id === movie.id) {
      this.selectedItem.set(resolved);
    }
  }

  previewSubtitle(item: any) {
    if (!item) return '';
    if (this.activeSection() === 'series' && !item.streamUrl) {
      const seasons = this.groupedSeasons(item).length;
      const episodeCount = item?.episodes?.length || 0;
      return `${seasons || 1} season${seasons === 1 ? '' : 's'} · ${episodeCount} episode${episodeCount === 1 ? '' : 's'}`;
    }
    return this.posterSubtitle(item) || item?.seriesTitle || item?.subtitle || item?.category || '';
  }

  primaryActionLabel(item: any) {
    if (!item) return 'Play';
    if (item.type === 'movie' || (item.type === 'series' && !item.streamUrl)) return 'Details';
    return 'Play';
  }

  itemDescription(item: any) {
    if (item?.loading && item.type === 'movie') return 'Loading full movie details from your IPTV provider...';
    if (item?.loading && item.type === 'series') return 'Loading seasons and episodes from your IPTV provider...';
    const metadata = item?.metadata || {};
    return metadata.plot || metadata.description || item?.description || item?.metadataLoadError || item?.subtitle || item?.category || 'Ready to play from your connected IPTV provider.';
  }

  selectedPreviewSeasonEpisodes(series: any) {
    const seasons = this.groupedSeasons(series);
    if (!seasons.length) return [];
    return (seasons.find((season) => season.seasonNumber === this.selectedSeriesSeason()) || seasons[0]).episodes || [];
  }

  selectedDetailSeasonEpisodes(series: any) {
    const seasons = this.groupedSeasons(series);
    if (!seasons.length) return [];
    return (seasons.find((season) => season.seasonNumber === this.selectedDetailSeason()) || seasons[0]).episodes || [];
  }

  playSeriesEpisode(series: any, episode: any) {
    const version = this.selectedSeriesVersion(series);
    this.selectedCatalogDetail.set(null);
    this.playMedia({
      ...episode,
      seriesArtworkUrl: getArtwork(series),
      seriesEpisodes: series?.episodes || [],
      sourceSeries: series,
      seriesVersions: this.mediaLanguageVersions(series),
      selectedVersionId: version?.id || series?.selectedVersionId || '',
      languageCode: version?.languageCode || series?.languageCode || episode?.languageCode,
      languageName: this.seriesLanguageLabel(version),
      sourceItem: version || series?.sourceItem,
    });
  }

  async openCatalogDetails(item: any) {
    if (!item) return;
    this.selectItem(item);
    this.selectedDetailSeason.set(1);

    if (item.type === 'movie') {
      const version = this.selectedMediaVersion(item);
      const loading = (version?.metadata?.xtreamType === 'movie' || item.metadata?.xtreamType === 'movie') && !this.movieInfoCache.has(this.movieInfoCacheKey(item, version));
      const prepared = this.prepareMovieDetail(item, version, { loading });
      this.selectedCatalogDetail.set(prepared);
      const resolved = await this.resolveMovieDetail(prepared);
      if (this.selectedCatalogDetail()?.id === resolved?.id && this.movieInfoCacheKey(this.selectedCatalogDetail()) === this.movieInfoCacheKey(resolved)) {
        this.selectedCatalogDetail.set(resolved);
      }
      return;
    }

    if (item.type === 'series' && !item.streamUrl) {
      const version = this.selectedSeriesVersion(item);
      const loading = this.canFetchSeriesEpisodes(item, version) && !this.seriesEpisodeCache.has(this.seriesEpisodeCacheKey(item, version)) && !version?.episodes?.length && !item.episodes?.length;
      const prepared = this.prepareSeriesDetail(item, version, { loading });
      this.selectedCatalogDetail.set(prepared);
      const resolved = await this.resolveSeriesEpisodes(prepared);
      const current = this.selectedCatalogDetail();
      if (current?.id === resolved?.id && this.seriesEpisodeCacheKey(current) === this.seriesEpisodeCacheKey(resolved)) {
        this.selectedCatalogDetail.set(resolved);
      }
    }
  }

  closeCatalogDetails() {
    this.selectedCatalogDetail.set(null);
    this.selectedDetailSeason.set(1);
  }

  async playCatalogDetail(item: any) {
    if (!item) return;
    if (item.type === 'series' && !item.streamUrl) {
      if (!item.episodes?.length) {
        const resolved = await this.resolveSeriesEpisodes(item);
        const current = this.selectedCatalogDetail();
        if (current?.id === resolved?.id && this.seriesEpisodeCacheKey(current) === this.seriesEpisodeCacheKey(resolved)) {
          this.selectedCatalogDetail.set(resolved);
        }
        item = resolved || item;
      }
      const episode = this.selectedDetailSeasonEpisodes(item)[0] || item.episodes?.[0];
      if (episode) {
        this.playSeriesEpisode(item, episode);
        return;
      }
      this.selectedCatalogDetail.set(null);
      void this.openSeries(item);
      return;
    }
    this.selectedCatalogDetail.set(null);
    if (item.type === 'movie') {
      const resolved = await this.resolveMovieDetail(item);
      this.playMedia(resolved);
      return;
    }
    this.playMedia(item);
  }

  backdropArtwork(item: any) {
    const metadata = item?.metadata || {};
    const backdrop = metadata.backdrop || metadata.backdropPath || metadata.backdrop_path;
    if (Array.isArray(backdrop)) return backdrop.find(Boolean) || getArtwork(item);
    return backdrop || getArtwork(item);
  }

  detailFacts(item: any) {
    if (!item) return [];
    const metadata = item.metadata || {};
    const releaseYear = String(metadata.releaseDate || metadata.added || '').match(/\b(?:19|20)\d{2}\b/)?.[0] || '';
    const genre = metadata.genre || item.subtitle || item.category || '';
    const rating = metadata.rating ? `Rating ${metadata.rating}` : '';
    const duration = metadata.duration || (item.durationSeconds ? `${Math.max(1, Math.round(Number(item.durationSeconds) / 60))}m` : '');
    const seasons = item.type === 'series' && !item.streamUrl ? `${this.groupedSeasons(item).length || 1} season${(this.groupedSeasons(item).length || 1) === 1 ? '' : 's'}` : '';
    const hasLanguageVersions = this.mediaLanguageVersions(item).length > 1;
    const language = hasLanguageVersions ? `Audio ${this.mediaLanguageLabel(this.selectedMediaVersion(item))}` : '';
    return [releaseYear, seasons || duration, language, genre, rating].filter(Boolean).slice(0, 5);
  }

  catalogVersions(item: any) {
    if (!item) return [];
    return this.mediaLanguageVersions(item);
  }

  catalogDetailPrimaryLabel(item: any) {
    if (!item) return 'Watch Now';
    if (item.type === 'series' && !item.streamUrl) return 'Start Season 1';
    return 'Watch Now';
  }

  castList(item: any) {
    const metadata = item?.metadata || {};
    const rawCast = metadata.cast || metadata.actors || metadata.actor || metadata.director || '';
    const cast = Array.isArray(rawCast)
      ? rawCast
      : String(rawCast).split(/[,|]/).map((name) => name.trim());
    return cast.filter(Boolean).slice(0, 6);
  }

  relatedItems(item: any) {
    if (!item) return [];
    const category = getCategoryName(item, 'movie');
    const sameCategory = this.movieItems().filter((movie: any) => movie.id !== item.id && getCategoryName(movie, 'movie') === category);
    return (sameCategory.length ? sameCategory : this.movieItems().filter((movie: any) => movie.id !== item.id)).slice(0, 6);
  }

  profileInitial(user: any) {
    const label = user?.user_metadata?.display_name || user?.email || 'N';
    return String(label).trim().slice(0, 1).toUpperCase() || 'N';
  }

  currentDateLabel() {
    return new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  }

  epgTimeLabel(offsetMinutes: number) {
    const date = new Date(Date.now() + offsetMinutes * 60 * 1000);
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  epgProgramTitle(channel: any, slot: number) {
    const metadata = channel?.metadata || {};
    const category = getCategoryName(channel, 'live');
    if (slot === 0) return metadata.tvgName || getDisplayTitle(channel);
    const labels = ['Live Coverage', 'Highlights', 'Next Up', 'Replay', 'Magazine'];
    return `${category} ${labels[(slot - 1) % labels.length]}`;
  }

  epgProgramTime(slot: number) {
    return `${this.epgTimeLabel(slot * 30)} - ${this.epgTimeLabel((slot + 1) * 30)}`;
  }

  upcomingPrograms(channel: any) {
    return [1, 2, 3].map((slot) => ({
      title: this.epgProgramTitle(channel, slot),
      time: this.epgProgramTime(slot),
    }));
  }

  episodeDurationLabel(episode: any) {
    const durationSeconds = Number(episode?.durationSeconds || episode?.metadata?.durationSeconds || 0);
    if (durationSeconds > 0) return `${Math.max(1, Math.round(durationSeconds / 60))}m`;
    const durationText = episode?.duration || episode?.metadata?.duration || '';
    if (durationText) return String(durationText);
    return '47m';
  }

  isFavorite(item: any) {
    return (this.userData.data().favorites || []).some((favorite: any) => favorite.id === item.id);
  }

  getSeriesContext(item: any) {
    if (item.type !== 'series' || !item.streamUrl) return item;
    const series = this.seriesShows().find((show: any) => show.id === item.seriesId || show.title === item.seriesTitle || show.episodes?.some((episode: any) => episode.id === item.id));
    if (!series?.episodes?.length && !item.seriesEpisodes?.length) return item;
    return {
      ...item,
      seriesTitle: item.seriesTitle || series?.title,
      seriesId: item.seriesId || series?.id,
      seriesArtworkUrl: item.seriesArtworkUrl || series?.coverUrl || series?.posterUrl || series?.logoUrl || '',
      seriesEpisodes: item.seriesEpisodes?.length ? item.seriesEpisodes : series?.episodes || [],
    };
  }

  playMedia(item: any) {
    if (!item) return;
    if (item.type === 'series' && !item.streamUrl) {
      void this.openSeries(item);
      return;
    }
    this.activeSection.set(item.type === 'movie' ? 'movie' : item.type === 'series' ? 'series' : 'live');
    this.activeMedia.set(this.getSeriesContext(item));
    window.setTimeout(() => void this.setupPlayer(), 0);
  }

  async openSeries(series: any) {
    const version = this.selectedSeriesVersion(series);
    const loading = this.canFetchSeriesEpisodes(series, version) && !this.seriesEpisodeCache.has(this.seriesEpisodeCacheKey(series, version)) && !version?.episodes?.length && !series?.episodes?.length;
    const prepared = this.prepareSeriesDetail(series, version, { loading });
    this.selectedSeries.set(prepared);
    const resolved = await this.resolveSeriesEpisodes(prepared);
    if (this.selectedSeries()?.id === resolved?.id) {
      this.selectedSeries.set(resolved);
    }
  }

  playEpisode(episode: any) {
    const series = this.selectedSeries();
    const version = this.selectedSeriesVersion(series);
    this.selectedSeries.set(null);
    this.playMedia({
      ...episode,
      seriesArtworkUrl: getArtwork(series),
      seriesEpisodes: series?.episodes || [],
      selectedVersionId: version?.id || series?.selectedVersionId || '',
      languageCode: version?.languageCode || series?.languageCode || episode?.languageCode,
      languageName: this.seriesLanguageLabel(version),
    });
  }

  async setupPlayer() {
    const media = this.activeMedia();
    const video = this.playerVideo?.nativeElement;
    if (!media || !video) return;
    this.destroyPlayer();
    this.showPlayerControls();
    this.playerStatus = 'Loading stream';
    this.playerError = '';
    this.playerPanel.set('none');
    this.playerIssueStatus = '';
    this.playerTime = 0;
    this.playerDuration = Number(media.durationSeconds) || 0;
    this.playerPaused = true;
    this.playerEngine = 'native';
    this.vlcFallbackTried = false;
    this.lastProgressSave = 0;

    try {
      const headers: any = {};
      if (media.userAgent) headers['User-Agent'] = media.userAgent;
      if (media.referer) headers.Referer = media.referer;
      if (media.origin) headers.Origin = media.origin;
      const sourceUrl = media.streamUrl || media.url || media.metadata?.streamUrl || '';
      if (!sourceUrl) {
        throw new Error('This item does not have a playable stream URL.');
      }
      const needsHeaderProxy = Object.keys(headers).length > 0;
      const candidates = getPlaybackCandidates(media, sourceUrl);
      this.playbackCandidates = needsHeaderProxy
        ? await Promise.all(candidates.map((candidate) => getProxyUrl(candidate, { headers })))
        : candidates;
      this.playbackCandidateIndex = 0;
      await this.loadPlaybackCandidate(0);
    } catch (error: any) {
      this.playerError = this.cleanPlaybackError(error?.message || 'Stream could not be loaded.');
      this.playerStatus = 'Error';
    }
  }

  showPlayerControls() {
    this.playerControlsVisible = true;
    this.schedulePlayerControlsHide();
  }

  schedulePlayerControlsHide() {
    if (this.playerHideTimer) window.clearTimeout(this.playerHideTimer);
    this.playerHideTimer = window.setTimeout(() => {
      if (this.activeMedia() && !this.playerPaused && !this.playerError && this.playerPanel() === 'none') this.playerControlsVisible = false;
    }, 2800);
  }

  clearPlaybackEngine(video?: HTMLVideoElement) {
    this.hlsPlayer?.destroy();
    this.hlsPlayer = null;
    if (this.mpegTsPlayer) {
      this.mpegTsPlayer.pause?.();
      this.mpegTsPlayer.unload?.();
      this.mpegTsPlayer.detachMediaElement?.();
      this.mpegTsPlayer.destroy?.();
      this.mpegTsPlayer = null;
    }
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  }

  async loadPlaybackCandidate(index: number) {
    const media = this.activeMedia();
    const video = this.playerVideo?.nativeElement;
    const streamUrl = this.playbackCandidates[index];
    if (!media || !video || !streamUrl) return;

    const loadId = ++this.playbackLoadId;
    this.playbackCandidateIndex = index;
    this.playerError = '';
    this.playerStatus = index > 0 ? 'Trying alternate stream' : 'Loading stream';
    this.clearPlaybackEngine(video);
    this.playerEngine = 'native';

    if (isHlsUrl(streamUrl) && Hls.isSupported()) {
      this.hlsPlayer = new Hls({ enableWorker: true, lowLatencyMode: media.type === 'live' });
      this.hlsPlayer.on(Hls.Events.ERROR, (_event, data: any) => {
        if (!data?.fatal || loadId !== this.playbackLoadId) return;
        this.zone.run(() => this.tryNextPlaybackCandidate(`Stream error: ${data.details || data.type || 'Playback failed'}.`, loadId));
      });
      this.hlsPlayer.loadSource(streamUrl);
      this.hlsPlayer.attachMedia(video);
    } else {
      video.src = streamUrl;
    }

    const resumeTime = Number(media.resumeTime || media.progressSeconds || 0) || 0;
    if (resumeTime > 0 && media.type !== 'live') video.currentTime = resumeTime;
    await video.play().catch(() => {});
    if (loadId === this.playbackLoadId) {
      this.syncPlayerState(video);
      if (!this.playerError) this.playerStatus = 'Ready';
    }
  }

  tryNextPlaybackCandidate(finalError: string, loadId = this.playbackLoadId) {
    if (loadId !== this.playbackLoadId) return true;
    const nextIndex = this.playbackCandidateIndex + 1;
    if (nextIndex < this.playbackCandidates.length) {
      this.playerStatus = 'Trying alternate stream';
      window.setTimeout(() => void this.loadPlaybackCandidate(nextIndex), 0);
      return true;
    }
    this.playerError = this.cleanPlaybackError(finalError);
    this.playerStatus = 'Error';
    return false;
  }

  destroyPlayer() {
    this.playbackLoadId += 1;
    this.playbackCandidates = [];
    this.playbackCandidateIndex = 0;
    this.clearPlaybackEngine(this.playerVideo?.nativeElement);
    void getNexoraBridge()?.stopMpvPlayback?.();
  }

  closePlayer() {
    const media = this.activeMedia();
    const video = this.playerVideo?.nativeElement;
    if (media && video && ['movie', 'series'].includes(media.type)) {
      this.userData.saveProgress(media, this.playerEngine === 'native' ? video.currentTime || 0 : this.playerTime || 0, this.playerDuration || video.duration || media.durationSeconds || 0);
    }
    this.destroyPlayer();
    this.activeMedia.set(null);
    this.playerPanel.set('none');
    this.playerControlsVisible = true;
  }

  syncPlayerState(video: HTMLVideoElement) {
    this.playerTime = Number.isFinite(video.currentTime) ? video.currentTime : 0;
    this.playerDuration = Number.isFinite(video.duration) ? video.duration : Number(this.activeMedia()?.durationSeconds) || 0;
    this.playerPaused = video.paused;
    this.playerMuted = video.muted;
    this.playerVolume = video.volume;
  }

  onPlayerLoaded(video: HTMLVideoElement) {
    if (this.playerEngine !== 'native') return;
    this.syncPlayerState(video);
    if (!this.playerError) this.playerStatus = 'Ready';
  }

  onPlayerTimeUpdate(video: HTMLVideoElement) {
    if (this.playerEngine !== 'native') return;
    this.syncPlayerState(video);
    const media = this.activeMedia();
    if (!media || !['movie', 'series'].includes(media.type)) return;
    const now = Date.now();
    if (now - this.lastProgressSave < 5000) return;
    this.lastProgressSave = now;
    this.userData.saveProgress(media, video.currentTime || 0, video.duration || media.durationSeconds || 0);
  }

  onPlayerPlaybackState(video: HTMLVideoElement) {
    if (this.playerEngine !== 'native') return;
    this.syncPlayerState(video);
    if (!this.playerError) this.playerStatus = video.paused ? 'Paused' : 'Playing';
    this.showPlayerControls();
  }

  onPlayerWaiting() {
    if (this.playerEngine !== 'native') return;
    if (!this.playerError) this.playerStatus = 'Buffering';
  }

  onPlayerError(video: HTMLVideoElement) {
    if (this.playerEngine !== 'native') return;
    const code = video.error?.code;
    const message = code ? `Playback error ${code}. The provider may be blocking this stream or using an unsupported codec.` : 'The stream could not be played.';
    this.tryNextPlaybackCandidate(message);
  }

  togglePlayback(video: HTMLVideoElement) {
    if (this.playerEngine === 'mpv') {
      void this.sendMpvCommand(['cycle', 'pause']);
      return;
    }
    if (this.playerEngine === 'external') return;
    if (video.paused) {
      void video.play().catch(() => {
        this.playerError = this.cleanPlaybackError('Playback could not start.');
        this.playerStatus = 'Error';
      });
    } else {
      video.pause();
    }
    this.syncPlayerState(video);
  }

  seekTo(video: HTMLVideoElement, value: string | number) {
    const nextTime = Number(value);
    if (!Number.isFinite(nextTime)) return;
    if (this.playerEngine === 'mpv') {
      void this.sendMpvCommand(['seek', nextTime, 'absolute+exact']);
      this.playerTime = nextTime;
      return;
    }
    if (this.playerEngine === 'external') return;
    video.currentTime = nextTime;
    this.syncPlayerState(video);
  }

  seekBy(video: HTMLVideoElement, offsetSeconds: number) {
    if (this.playerEngine === 'mpv') {
      void this.sendMpvCommand(['seek', offsetSeconds, 'relative+exact']);
      return;
    }
    if (this.playerEngine === 'external') return;
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const nextTime = Math.max(0, Math.min(duration || Number.MAX_SAFE_INTEGER, (video.currentTime || 0) + offsetSeconds));
    video.currentTime = nextTime;
    this.syncPlayerState(video);
  }

  toggleMute(video: HTMLVideoElement) {
    if (this.playerEngine === 'mpv') {
      void this.sendMpvCommand(['cycle', 'mute']);
      return;
    }
    if (this.playerEngine === 'external') return;
    video.muted = !video.muted;
    this.syncPlayerState(video);
  }

  setVolume(video: HTMLVideoElement, value: string | number) {
    const nextVolume = Math.max(0, Math.min(1, Number(value)));
    if (!Number.isFinite(nextVolume)) return;
    if (this.playerEngine === 'mpv') {
      this.playerVolume = nextVolume;
      void this.sendMpvCommand(['set_property', 'volume', Math.round(nextVolume * 100)]);
      return;
    }
    if (this.playerEngine === 'external') return;
    video.volume = nextVolume;
    video.muted = nextVolume === 0;
    this.syncPlayerState(video);
  }

  toggleFullscreen(video: HTMLVideoElement) {
    if (this.playerEngine === 'mpv') {
      void this.sendMpvCommand(['cycle', 'fullscreen']);
      return;
    }
    if (this.playerEngine === 'external') return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void video.requestFullscreen?.();
    }
  }

  getPlaybackHeaders(media: any) {
    const headers: any = {};
    if (media?.userAgent) headers['User-Agent'] = media.userAgent;
    if (media?.referer) headers.Referer = media.referer;
    if (media?.origin) headers.Origin = media.origin;
    return headers;
  }

  cleanPlaybackError(message = '') {
    const text = String(message || '').toLowerCase();
    if (text.includes('mpv') && (text.includes('missing') || text.includes('not found') || text.includes('spawn') || text.includes('unavailable'))) {
      return 'Advanced playback engine is missing. Please install or bundle mpv.';
    }
    if (text.includes('vlc') && (text.includes('not found') || text.includes('missing') || text.includes('unavailable'))) {
      return 'VLC fallback is not installed or could not be opened.';
    }
    if (text.includes('403') || text.includes('forbidden')) return 'This stream is blocked by the provider or your account cannot access it.';
    if (text.includes('404') || text.includes('not found')) return 'This provider lists the item, but the stream URL is dead.';
    if (text.includes('401') || text.includes('unauthorized') || text.includes('expired')) return 'Your provider login may be expired or unauthorized for this stream.';
    if (text.includes('timeout') || text.includes('timed out')) return 'The provider did not send media fast enough. Try another source or retry.';
    if (text.includes('codec') || text.includes('demux') || text.includes('invalid data')) return 'This stream uses a format the current player cannot decode.';
    return String(message || 'The stream could not be played.');
  }

  togglePlayerPanel(panel: PlayerPanel) {
    this.playerPanel.set(this.playerPanel() === panel ? 'none' : panel);
    this.playerControlsVisible = true;
    if (this.playerHideTimer) window.clearTimeout(this.playerHideTimer);
  }

  closePlayerPanel() {
    this.playerPanel.set('none');
    this.schedulePlayerControlsHide();
  }

  openPlayerInfo() {
    this.togglePlayerPanel('info');
  }

  getSeriesForActiveEpisode(media: any) {
    if (!media || media.type !== 'series') return null;
    const fromMedia = media.sourceSeries;
    const familyKey = getTitleFamilyKey({ title: media.seriesTitle || media.title });
    const found = this.seriesShows().find((show: any) => (
      show.id === media.seriesId ||
      show.title === media.seriesTitle ||
      getTitleFamilyKey(show) === familyKey ||
      show.episodes?.some((episode: any) => episode.id === media.id)
    ));
    const series = found || fromMedia;
    if (!series) return null;
    return {
      ...series,
      versions: media.seriesVersions?.length ? media.seriesVersions : series.versions || [],
    };
  }

  backToDetailsFromPlayer() {
    const media = this.activeMedia();
    if (!media) {
      this.closePlayer();
      return;
    }
    const detailTarget = media.type === 'series' ? this.getSeriesForActiveEpisode(media) : media.type === 'movie' ? media : null;
    this.closePlayer();
    if (detailTarget) void this.openCatalogDetails(detailTarget);
  }

  subtitleTrackOptions(video?: HTMLVideoElement) {
    const tracks = Array.from(video?.textTracks || []);
    return tracks.map((track: TextTrack, index) => ({
      index,
      label: track.label || track.language || `Subtitle ${index + 1}`,
      language: track.language || '',
      mode: track.mode,
    }));
  }

  selectedSubtitleLabel(video?: HTMLVideoElement) {
    const selected = this.subtitleTrackOptions(video).find((track) => track.mode === 'showing');
    return selected?.label || 'Off';
  }

  selectSubtitleTrack(video: HTMLVideoElement, index: number) {
    const tracks = Array.from(video?.textTracks || []);
    tracks.forEach((track: TextTrack, trackIndex) => {
      track.mode = trackIndex === index ? 'showing' : 'disabled';
    });
    this.playerStatus = index >= 0 ? `Subtitles: ${this.selectedSubtitleLabel(video)}` : 'Subtitles off';
  }

  playerAudioVersions(media: any) {
    if (!media) return [];
    const versions = media.type === 'series' && media.seriesVersions?.length
      ? media.seriesVersions
      : this.mediaLanguageVersions(media);
    if (versions.length) return versions;
    return [{
      ...media,
      id: media.selectedVersionId || media.id || 'current',
      languageCode: media.languageCode || media.metadata?.languageCode || 'ORIGINAL',
      languageName: media.languageName || media.metadata?.languageName || 'Original',
    }];
  }

  selectedPlayerAudioVersion(media: any) {
    const versions = this.playerAudioVersions(media);
    if (!versions.length) return null;
    const selectedId = media?.selectedVersionId || media?.activeVersionId || media?.sourceItem?.id || this.audioSelections()[this.audioSelectionKey(media)];
    return versions.find((version: any) => version.id === selectedId) || versions[0];
  }

  async selectPlayerAudioVersion(media: any, version: any) {
    if (!media || !version) return;
    this.playerStatus = `Switching to ${this.mediaLanguageLabel(version)}`;
    this.playerPanel.set('none');

    if (media.type === 'series') {
      const series = this.getSeriesForActiveEpisode(media);
      if (!series) {
        this.playerStatus = 'Only one audio version is available for this episode.';
        return;
      }
      this.rememberMediaVersionSelection(series, version);
      const prepared = this.prepareSeriesDetail(series, version, { loading: true, episodes: version.episodes || [] });
      const resolved = await this.resolveSeriesEpisodes(prepared);
      const seasonNumber = Number(media.seasonNumber || 1) || 1;
      const episodeNumber = Number(media.episodeNumber || 1) || 1;
      const episode = (resolved?.episodes || []).find((candidate: any) => (
        Number(candidate.seasonNumber || 1) === seasonNumber &&
        Number(candidate.episodeNumber || 1) === episodeNumber
      )) || (resolved?.episodes || []).find((candidate: any) => getTitleFamilyKey(candidate) === getTitleFamilyKey(media));
      if (episode) {
        this.playSeriesEpisode(resolved, episode);
      } else {
        this.playerStatus = 'This audio version does not include the current episode.';
      }
      return;
    }

    if (media.type === 'movie') {
      this.rememberMediaVersionSelection(media, version);
      const resolved = await this.resolveMovieDetail({ ...media, versions: media.versions?.length ? media.versions : this.playerAudioVersions(media) });
      this.playMedia(resolved);
      return;
    }

    this.playerStatus = 'Only one audio track is available.';
  }

  setPlayerPlaybackSpeed(video: HTMLVideoElement, speed: number) {
    const nextSpeed = Math.max(0.25, Math.min(2, Number(speed) || 1));
    this.playerPlaybackSpeed = nextSpeed;
    if (this.playerEngine === 'mpv') {
      void this.sendMpvCommand(['set_property', 'speed', nextSpeed]);
    } else if (this.playerEngine === 'native') {
      video.playbackRate = nextSpeed;
    }
    this.playerStatus = `Speed ${nextSpeed}x`;
  }

  setPlayerAspectRatio(mode: PlayerAspectRatio) {
    this.playerAspectRatio = mode;
    this.playerStatus = `Aspect ratio: ${mode}`;
  }

  playbackSourceOptions() {
    return this.playbackCandidates.map((url, index) => ({
      url,
      index,
      label: index === 0 ? 'Primary source' : `Alternate source ${index + 1}`,
      kind: getStreamKind(this.activeMedia(), url).toUpperCase(),
    }));
  }

  selectPlaybackCandidate(index: number) {
    if (index < 0 || index >= this.playbackCandidates.length) return;
    void this.loadPlaybackCandidate(index);
    this.playerPanel.set('none');
  }

  retryCurrentStream() {
    this.playerIssueStatus = '';
    this.playerError = '';
    if (this.playbackCandidates.length) {
      void this.loadPlaybackCandidate(this.playbackCandidateIndex);
      return;
    }
    void this.setupPlayer();
  }

  tryAnotherPlayerSource() {
    const nextIndex = this.playbackCandidateIndex + 1;
    this.playerError = '';
    if (nextIndex < this.playbackCandidates.length) {
      void this.loadPlaybackCandidate(nextIndex);
      return;
    }
    this.playerStatus = 'Playback failed';
    this.playerError = 'No alternate in-app stream source is available for this item.';
  }

  openAdvancedPlayerSetup() {
    this.playerIssueStatus = 'Advanced playback engine is missing. Bundle mpv in the app resources or install it in /Applications, /opt/homebrew/bin, or /usr/local/bin.';
    this.playerPanel.set('settings');
    this.playerControlsVisible = true;
  }

  reportPlaybackIssue() {
    this.playerIssueStatus = 'Playback issue saved locally. Provider diagnostics and support reporting are coming soon.';
  }

  handleMpvEvent(event: any) {
    if (!event || this.playerEngine !== 'mpv') return;
    if (event.type === 'status') {
      if (Number.isFinite(event.candidateIndex)) this.playbackCandidateIndex = Number(event.candidateIndex);
      this.playerStatus = event.status === 'starting' ? 'Advanced player starting' : event.status;
      return;
    }
    if (event.type === 'loaded') {
      if (Number.isFinite(event.candidateIndex)) this.playbackCandidateIndex = Number(event.candidateIndex);
      this.playerStatus = 'Playing with advanced player';
      this.playerPaused = false;
      return;
    }
    if (event.type === 'retry') {
      if (Number.isFinite(event.candidateIndex)) this.playbackCandidateIndex = Number(event.candidateIndex);
      this.playerStatus = `Retrying stream ${event.attempt}/${event.maxAttempts}`;
      return;
    }
    if (event.type === 'fallback') {
      if (Number.isFinite(event.candidateIndex)) this.playbackCandidateIndex = Number(event.candidateIndex);
      this.playerStatus = 'Trying alternate stream format';
      return;
    }
    if (event.type === 'property') {
      if (event.name === 'time-pos') this.playerTime = Number(event.value) || 0;
      if (event.name === 'duration') this.playerDuration = Number(event.value) || this.playerDuration;
      if (event.name === 'pause') this.playerPaused = Boolean(event.value);
      if (event.name === 'mute') this.playerMuted = Boolean(event.value);
      if (event.name === 'volume') this.playerVolume = Math.max(0, Math.min(1, Number(event.value) / 100));
      return;
    }
    if (event.type === 'error') {
      if (Number.isFinite(event.candidateIndex)) this.playbackCandidateIndex = Number(event.candidateIndex);
      this.playerStatus = 'Advanced player failed';
      this.playerError = this.cleanPlaybackError(event.message || 'mpv could not play this stream.');
      if (event.exhausted) void this.launchVlcFallback();
      return;
    }
    if (event.type === 'ended') {
      this.playerStatus = 'Ended';
      this.playerPaused = true;
      return;
    }
    if (event.type === 'stopped') {
      this.playerPaused = true;
    }
  }

  async launchVlcFallback() {
    this.playerEngine = 'native';
    this.playerStatus = 'Playback failed';
    this.playerError = this.playerError || 'External player fallback is disabled. Nexora only plays video inside the app.';
  }

  sendMpvCommand(command: any[]) {
    return getNexoraBridge()?.mpvCommand?.(command);
  }

  async downloadMedia() {
    await this.requestDownload(this.activeMedia());
  }

  async requestDownload(item: any) {
    if (!item) return;
    this.pendingDownloadItem = item;
    if (!this.hasActivePackage()) {
      this.openDownloadPaywall(item);
      return;
    }
    await this.startDownloadFlow(item);
  }

  async resolveDownloadMedia(item: any) {
    if (!item) return null;
    if (item.type === 'series' && !item.streamUrl) {
      const resolved = await this.resolveSeriesEpisodes(item);
      const episode = this.selectedDetailSeasonEpisodes(resolved)[0] || resolved?.episodes?.[0];
      return episode ? {
        ...episode,
        seriesArtworkUrl: getArtwork(resolved),
        seriesEpisodes: resolved?.episodes || [],
        selectedVersionId: this.selectedSeriesVersion(resolved)?.id || '',
        languageCode: this.selectedSeriesVersion(resolved)?.languageCode || episode.languageCode || resolved?.languageCode,
        languageName: this.mediaLanguageLabel(this.selectedSeriesVersion(resolved)),
      } : null;
    }
    if (item.type === 'movie') {
      return this.resolveMovieDetail(item);
    }
    return item.streamUrl ? item : null;
  }

  downloadTitle(media: any) {
    if (!media) return 'Nexora media';
    if (media.type === 'series') {
      const season = String(media.seasonNumber || 1).padStart(2, '0');
      const episode = String(media.episodeNumber || 1).padStart(2, '0');
      return `${media.seriesTitle || media.title || 'Series'} S${season}E${episode}`;
    }
    return getDisplayTitle(media);
  }

  async startDownloadFlow(item: any) {
    const nexora = getNexoraBridge();
    if (!nexora?.downloadMedia) {
      this.downloadStatus = 'Downloads need the Electron desktop app.';
      return;
    }
    const media = await this.resolveDownloadMedia(item);
    if (!media?.streamUrl) {
      this.downloadStatus = 'No download URL is available for the selected version.';
      return;
    }

    this.pendingDownloadItem = media;
    this.downloadBusy = true;
    this.downloadProgress = 0;
    this.downloadStatus = 'Choose location';
    if (this.activeMedia()?.id === media.id) this.playerStatus = 'Choose download location';

    try {
      const result = await nexora.downloadMedia({
        mediaId: media.id,
        url: media.streamUrl,
        title: this.downloadTitle(media),
        headers: this.getPlaybackHeaders(media),
      });
      this.downloadBusy = false;
      this.downloadProgress = result?.ok ? 100 : null;
      this.downloadStatus = result?.ok ? 'Downloaded' : result?.cancelled ? 'Download cancelled' : result?.error || 'Download failed';
      if (this.activeMedia()?.id === media.id) this.playerStatus = result?.ok ? 'Downloaded' : 'Ready';
    } catch (error: any) {
      this.downloadBusy = false;
      this.downloadProgress = null;
      this.downloadStatus = error?.message || 'Download failed';
      if (this.activeMedia()?.id === media.id) this.playerStatus = this.downloadStatus;
    }
  }

  handleDownloadProgress(event: any) {
    if (!event) return;
    if (Number.isFinite(event.percent)) this.downloadProgress = Number(event.percent);
    if (event.status === 'downloading') {
      this.downloadBusy = true;
      const progress = Number.isFinite(event.percent) ? ` ${event.percent}%` : '';
      this.downloadStatus = `Downloading${progress}`;
    }
    if (event.status === 'completed') {
      this.downloadBusy = false;
      this.downloadProgress = 100;
      this.downloadStatus = 'Downloaded';
    }
    if (event.status === 'failed') {
      this.downloadBusy = false;
      this.downloadProgress = null;
      this.downloadStatus = event.error || 'Download failed';
    }
  }

  playerKicker(media: any) {
    if (!media) return '';
    if (media.type === 'series') {
      const season = Number(media.seasonNumber || 1) || 1;
      const episode = Number(media.episodeNumber || 1) || 1;
      return `S${season}, E${episode}`;
    }
    if (media.type === 'live') return media.category || media.subtitle || 'Live TV';
    return media.metadata?.genre || media.subtitle || media.category || 'Movie';
  }

  playerDisplayTitle(media: any) {
    if (!media) return '';
    if (media.type === 'series') return media.seriesTitle || media.title || media.episodeTitle || 'Series';
    return this.itemTitle(media);
  }

  nextSeriesEpisode() {
    const media = this.activeMedia();
    const episodes = media?.seriesEpisodes || [];
    if (!media || media.type !== 'series' || !episodes.length) return null;
    const index = episodes.findIndex((episode: any) => episode.id === media.id);
    return index >= 0 ? episodes[index + 1] || null : null;
  }

  playNextSeriesEpisode() {
    const nextEpisode = this.nextSeriesEpisode();
    const media = this.activeMedia();
    if (!nextEpisode || !media) return;
    this.playMedia({
      ...nextEpisode,
      seriesArtworkUrl: media.seriesArtworkUrl,
      seriesEpisodes: media.seriesEpisodes || [],
    });
  }

  groupedSeasons(series: any) {
    return groupEpisodesBySeason(series?.episodes || []);
  }

  itemArtwork(item: any) {
    return getArtwork(item);
  }

  resumeSubtitle(item: any) {
    const progress = formatTime(Number(item?.progressSeconds) || 0);
    return `Resume at ${progress}${item?.seriesTitle ? ` · ${item.seriesTitle}` : ''}`;
  }

  cardAccent(item: any) {
    return item?.accent || '#A855F7';
  }

  playerDurationLabel() {
    const media = this.activeMedia();
    if (media?.type === 'live' && (!this.playerDuration || !Number.isFinite(this.playerDuration))) return 'Live';
    return formatTime(this.playerDuration || Number(media?.durationSeconds) || 0);
  }

  displayTime(seconds: number) {
    return formatTime(seconds);
  }
}
