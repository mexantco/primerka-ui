import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as MediaLibrary from 'expo-media-library';
import { saveToLibraryAsync as saveToLibraryLegacy } from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, {
  Easing as ReEasing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { openBrowserAsync, WebBrowserPresentationStyle } from 'expo-web-browser';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BlurTargetLayer, BlurTargetProvider } from '@/components/primerka/blur-target-context';
import {
  ConfirmHost,
  ConfirmSheet,
  ConfirmSheetMount,
  useConfirm,
  type ConfirmOptions,
} from '@/components/primerka/confirm-sheet';
import { CropModal } from '@/components/primerka/crop-modal';
import { FrostedSurface } from '@/components/primerka/frosted-surface';
import { FullscreenLoader } from '@/components/primerka/fullscreen-loader';
import { GlassBtn } from '@/components/primerka/glass-button';
import { GlassIconBtn } from '@/components/primerka/glass-icon-button';
import {
  LookStripRow,
  useLookStripPager,
  useOrigNeighborPager,
} from '@/components/primerka/look-strip-pager';
import { LOOKS_STRIP_H, LooksExpandBlock } from '@/components/primerka/looks-gallery';
import { PRODUCTS_STRIP_H, ProductsExpandBlock } from '@/components/primerka/products-gallery';
import { ProfileSheet } from '@/components/primerka/profile-sheet';
import { ShowcaseScreen } from '@/components/primerka/showcase-screen';
import { OnboardingSpotlight } from '@/components/primerka/onboarding-spotlight';
import { showToast } from '@/components/primerka/toast';
import { resetAccountLocalData } from '@/lib/storage';
import { tryonModelLabel } from '@/lib/tryon-models';
import { AppBackground, AppSheetBackground } from '@/components/primerka/app-background';
import {
  fetchMyShowcase,
  fetchPersons,
  getApiBase,
  listSupport,
  personImageUrl,
  publishShowcase,
  resolveMediaUrl,
  sendClientLog,
  unpublishShowcase,
} from '@/lib/api';
import { comboKey } from '@/lib/combo';
import { describeError } from '@/lib/errors';
import { GARMENT_SLOT_LABELS, garmentSlotForProduct, slotLabelRu } from '@/lib/garment';
import { productDisplayImage } from '@/lib/product-image';
import type { EnhanceQuality, LookCacheRow, ModelPrices, Product, SavedPerson } from '@/lib/types';
import { useIncomingWbProduct } from '@/hooks/use-incoming-wb-product';
import { MeasuredTarget, useMeasureTarget } from '@/hooks/use-measure-target';
import { useOnboarding } from '@/hooks/use-onboarding';
import {
  extractProductUrl,
  MARKETPLACE_LABEL,
  webviewMarketplaceFor,
  type WebviewMarketplace,
} from '@/lib/wb-url';
import {
  CardImportWebView,
  type CardImportTrace,
  type ImportedCard,
} from '@/components/primerka/card-import-webview';
import { usePrimerkaStore } from '@/store/primerka-store';
import { primerkaColors, primerkaFontFamily, primerkaLayout } from '@/theme/primerka';
import { creditsForLook, creditsHint } from '@/lib/credits';

/**
 * Верхний отступ панели кнопок поверх кадра. Он же задаёт границу между зоной
 * кнопок и зоной кадра: тап ниже этой отметки может считаться тапом по кадру.
 */
const STAGE_OVERLAY_PAD_TOP = 28;

export function PrimerkaScreen(props: {
  onSignOut: () => void;
  /** Мягкое удаление профиля: сервер закрывает вход, приложение разлогинивается. */
  onDeleteAccount: () => Promise<void>;
  accountPhone?: string | null;
}) {
  // ConfirmHost снаружи хуков: иначе useConfirm() берёт пустой контекст и
  // «подтвердить» молча ничего не делает (в т.ч. публикация на выставку).
  return (
    <BlurTargetProvider>
      <ConfirmHost>
        <PrimerkaScreenBody {...props} />
      </ConfirmHost>
    </BlurTargetProvider>
  );
}

function PrimerkaScreenBody({
  onSignOut,
  onDeleteAccount,
  accountPhone,
}: {
  onSignOut: () => void;
  onDeleteAccount: () => Promise<void>;
  accountPhone?: string | null;
}) {
  const confirm = useConfirm();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const containerW = Math.min(width, primerkaLayout.maxWidth);
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 8 : 0);
  const stageMin = Math.max(240, Math.round(height * 0.42));

  const store = usePrimerkaStore();
  const {
    hydrated,
    bootstrap,
    products,
    lookSelected,
    activeUid,
    detailOpen,
    addMode,
    personHash,
    personPreviewUri,
    personOnServer,
    lookCache,
    stageImageUri,
    stageFocus,
    tryonMsg,
    tryonMsgKind,
    tryonBusy,
    tryonFailComboKey,
    tryonFailKind,
    expandedCacheKey,
    syncStageFromSelection,
    persistProducts,
    setAddMode,
    closeProductPanel,
    openProduct,
    toggleLook,
    resolveNewProduct,
    importNewProduct,
    setProductCategory,
    addManualProduct,
    tryOnNow,
    selectProductImage,
    deleteProduct,
    runTryonRequest,
    tryonPrimaryModel,
    tryonAltModel,
    tryonModelCatalog,
    deleteCurrentLook,
    setHoldOriginal,
    holdOriginalActive,
    setExpandedCacheKey,
    setStageFocus,
    showResultRow,
    slotWarning,
    activatePerson,
    applyCroppedUpload,
    deleteSavedPerson,
    enhancePerson,
    enhanceBusy,
    enhancePrices,
    enhancedFrom,
    refreshBalance,
  } = store;

  const panelOpen = addMode || (detailOpen && !!activeUid);
  const productSheetMaxH = useMemo(() => Math.round(Math.min(height * 0.78, height * 0.55)), [height]);

  const [personPickerOpen, setPersonPickerOpen] = useState(false);
  /** Лоадер на время работы с фото: загрузка нового кадра и удаление. */
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const [persons, setPersons] = useState<SavedPerson[]>([]);
  const [regenOpen, setRegenOpen] = useState(false);
  const [enhanceOpen, setEnhanceOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  // Шаг назад внутри выставки: аппаратная кнопка должна сначала вернуть из
  // лука на сетку, и только потом закрывать саму выставку.
  const showcaseBack = useRef<(() => void) | null>(null);
  const [publishedLooks, setPublishedLooks] = useState<Set<string>>(new Set());
  /** В какой раздел открыть шит профиля (после 402 — сразу баланс). */
  const [profileStart, setProfileStart] = useState<'menu' | 'balance' | 'invite' | 'support' | 'settings'>(
    'menu',
  );
  const [supportUnread, setSupportUnread] = useState(0);
  const [regenExtra, setRegenExtra] = useState('');
  const [addUrl, setAddUrl] = useState('');
  /** Ссылка Lamoda, которую сейчас разбирает скрытый WebView. */
  const [cardImport, setCardImport] = useState<
    { url: string; marketplace: WebviewMarketplace } | null
  >(null);
  const [addManualOpen, setAddManualOpen] = useState(false);
  const [manualLink, setManualLink] = useState('');
  /** Категория для ручного добавления и для карточки уже добавленного товара. */
  const [manualCategory, setManualCategory] = useState('other');
  const [manualImageUri, setManualImageUri] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropUrl, setCropUrl] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<Blob | null>(null);
  const [cropIsNew, setCropIsNew] = useState(false);
  const [stageBox, setStageBox] = useState({ w: 0, h: 0 });
  const [fsOpen, setFsOpen] = useState(false);
  // В покое видны обе ленты. Разворот одной скрывает вторую, чтобы она не просвечивала.
  const [looksGalleryOpen, setLooksGalleryOpen] = useState(false);
  const [productsGalleryOpen, setProductsGalleryOpen] = useState(false);
  /** Кадр на сцене не загрузился: адрес есть, а показывать нечего. */
  const [stageImageBroken, setStageImageBroken] = useState(false);
  useEffect(() => {
    // Новый адрес кадра — прежняя ошибка загрузки к нему уже не относится.
    setStageImageBroken(false);
  }, [stageImageUri]);
  const [galleryEmbed, setGalleryEmbed] = useState<'add' | 'product' | null>(null);
  const [productsGalleryVisual, setProductsGalleryVisual] = useState(false);
  const [looksGalleryVisual, setLooksGalleryVisual] = useState(false);
  const [productCardH, setProductCardH] = useState(PRODUCTS_STRIP_H + 12);
  const [productSheetBodyH, setProductSheetBodyH] = useState(0);
  const showStageGlass = !productsGalleryVisual && !looksGalleryVisual;
  const [fsOrigin, setFsOrigin] = useState<StageRect | null>(null);
  const showProductSheet = panelOpen && !fsOpen && !productsGalleryOpen;
  /** Шторка товара / добавления или embed в галерее — убираем кнопки с кадра. */
  const hideStageProductChrome =
    !fsOpen && panelOpen && (!productsGalleryOpen || galleryEmbed != null);
  /** Режим добавления: существующие товары в ленте приглушены. */
  const dimProductsForAdd =
    addMode && (showProductSheet || (productsGalleryOpen && galleryEmbed === 'add'));
  const sheetP = useSharedValue(showProductSheet ? 1 : 0);
  const productsProgress = useSharedValue(0);
  const looksProgress = useSharedValue(0);
  const stageRef = useRef<View>(null);
  /** Высота панели кнопок: из неё же считаем зону, где тап — это кнопка, а не кадр. */
  const stageOverlayH = useRef(0);
  /** Рамка кадра в окне: стеклянные кнопки рисуем соседом BlurTarget, а не внутри. */
  const [stageFrame, setStageFrame] = useState({ x: 0, y: 0, w: 0, h: 0 });

  const syncStageChromeFrame = useCallback(() => {
    stageRef.current?.measureInWindow((x, y, w, h) => {
      if (w > 0 && h > 0) setStageFrame({ x, y, w, h });
    });
  }, []);

  useLayoutEffect(() => {
    syncStageChromeFrame();
  }, [
    syncStageChromeFrame,
    productCardH,
    productSheetBodyH,
    showProductSheet,
    productsGalleryOpen,
    looksGalleryOpen,
    productsGalleryVisual,
    looksGalleryVisual,
    containerW,
    stageMin,
    stageBox.h,
    stageBox.w,
  ]);

  // Непрочитанные ответы поддержки: цифра на плитке профиля и точка на его кнопке.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const data = await listSupport();
        if (alive) setSupportUnread(data.unread);
      } catch {
        // нет связи — точку просто не показываем
      }
    })();
    return () => {
      alive = false;
    };
  }, [profileOpen]);

  // Список публикаций спрашиваем заново и после удаления лука: сервер снимает
  // публикацию вместе с луком, и локальный набор обязан это увидеть.
  const refreshPublishedLooks = useCallback(() => {
    fetchMyShowcase()
      .then((items) => {
        setPublishedLooks(new Set(items.map((item) => `${item.person_hash}|${item.combo_key}`)));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshPublishedLooks();
  }, [personHash, refreshPublishedLooks]);

  const currentLookKey =
    personHash && stageFocus !== '__original__' && lookCache[stageFocus] ? `${personHash}|${stageFocus}` : '';
  const currentLookPublic = currentLookKey ? publishedLooks.has(currentLookKey) : false;

  const toggleShowcase = useCallback(() => {
    if (!personHash || !currentLookKey) return;
    const combo = stageFocus;
    if (publishedLooks.has(currentLookKey)) {
      void (async () => {
        try {
          await unpublishShowcase(personHash, combo);
          setPublishedLooks((prev) => {
            const next = new Set(prev);
            next.delete(currentLookKey);
            return next;
          });
          showToast('Лук снят с выставки');
        } catch (error) {
          showToast(error);
        }
      })();
      return;
    }
    confirm({
      title: 'На выставку',
      message: 'Лук увидят другие люди. На кадре будет лицо с этого фото.',
      buttons: [
        { label: 'Отмена', tone: 'secondary' },
        {
          label: 'Опубликовать',
          onPress: () => {
            void (async () => {
              try {
                await publishShowcase(personHash, combo);
                setPublishedLooks((prev) => new Set(prev).add(currentLookKey));
                showToast('Лук на выставке');
              } catch (error) {
                showToast(error);
              }
            })();
          },
        },
      ],
    });
  }, [confirm, currentLookKey, personHash, publishedLooks, stageFocus]);

  const confirmDeleteCurrentLook = useCallback(
    (afterDelete?: () => void) => {
      if (stageFocus === '__original__' || !lookCache[stageFocus]) return;
      confirm({
        title: 'Удалить лук?',
        message: 'Примерка исчезнет с этого фото. Её можно снова сгенерировать.',
        buttons: [
          { label: 'Отмена', tone: 'secondary' },
          {
            label: 'Удалить',
            tone: 'danger',
            onPress: () => {
              void deleteCurrentLook()
                .then(() => refreshPublishedLooks())
                .then(() => afterDelete?.());
            },
          },
        ],
      });
    },
    [confirm, deleteCurrentLook, lookCache, refreshPublishedLooks, stageFocus],
  );

  // 402 от генерации — сервер сказал «пополните баланс», открываем раздел
  // баланса внутри шита профиля.
  useEffect(() => {
    if (!store.needTopup) return;
    setProfileStart('balance');
    setProfileOpen(true);
    usePrimerkaStore.setState({ needTopup: false });
  }, [store.needTopup]);

  // Прокрутка галереи кадров: свой PanResponder + сдвиг ряда (ScrollView в этом
  // контексте на Android прокрутку не включает — проверено двумя вариантами).
  const galleryW = useRef(0);
  const galleryContentW = useRef(0);
  const galleryDrag = useRef(new Animated.Value(0)).current;
  const galleryOffset = useRef(0);
  const galleryPan = useRef(
    PanResponder.create({
      // Capture-фаза: без неё дочерние Pressable (миниатюры) удерживают жест
      // и свайп до контейнера не доходит.
      onMoveShouldSetPanResponderCapture: (_e, g) =>
        Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => {
        galleryDrag.stopAnimation((value) => {
          galleryOffset.current = typeof value === 'number' ? value : galleryOffset.current;
        });
      },
      onPanResponderMove: (_e, g) => {
        const max = Math.max(0, galleryContentW.current - galleryW.current);
        galleryDrag.setValue(Math.min(0, Math.max(-max, galleryOffset.current + g.dx)));
      },
      onPanResponderRelease: (_e, g) => {
        const max = Math.max(0, galleryContentW.current - galleryW.current);
        const released = Math.min(0, Math.max(-max, galleryOffset.current + g.dx));
        // Инерция: проекция по скорости + spring к clamp (у Animated.decay нет границ).
        const projected = released + g.vx * 140;
        const clamped = Math.min(0, Math.max(-max, projected));
        galleryOffset.current = clamped;
        Animated.spring(galleryDrag, {
          toValue: clamped,
          velocity: g.vx,
          damping: 26,
          stiffness: 200,
          mass: 0.85,
          useNativeDriver: true,
        }).start();
      },
      onPanResponderTerminate: () => {
        galleryDrag.stopAnimation((value) => {
          const max = Math.max(0, galleryContentW.current - galleryW.current);
          const clamped = Math.min(0, Math.max(-max, typeof value === 'number' ? value : galleryOffset.current));
          galleryOffset.current = clamped;
          galleryDrag.setValue(clamped);
        });
      },
    }),
  ).current;

  const stageKeys = useMemo(() => sortedLookKeys(lookCache), [lookCache]);
  const stageW = stageBox.w;

  // Фон фиксированного размера. На UI-потоке меняется только высота клипа.
  const sheetBodyH = productSheetBodyH > 0 ? productSheetBodyH : productSheetMaxH;
  const productChromeBgImageH = productCardH + sheetBodyH;
  const cardHSV = useSharedValue(productCardH);
  const bodyHSV = useSharedValue(sheetBodyH);
  cardHSV.value = productCardH;
  bodyHSV.value = sheetBodyH;
  useEffect(() => {
    sheetP.value = withTiming(showProductSheet ? 1 : 0, {
      duration: showProductSheet ? 280 : 220,
      easing: ReEasing.out(ReEasing.cubic),
    });
  }, [sheetP, showProductSheet]);
  // Картинка не масштабируется: растёт только клип, и это считает UI-поток.
  const chromeClipStyle = useAnimatedStyle(() => ({
    height: sheetP.value * (cardHSV.value + bodyHSV.value),
  }));
  const sheetClipStyle = useAnimatedStyle(() => {
    const card = Math.max(cardHSV.value, 1);
    const sheet = Math.max(bodyHSV.value, 1);
    return { height: Math.max(0, sheetP.value * (card + sheet) - card) };
  });
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: sheetP.value,
  }));
  // Стекло кадра гаснет на UI-потоке вместе с разворотом галереи, без setState.
  const stageChromeStyle = useAnimatedStyle(() => {
    const covering = Math.max(productsProgress.value, looksProgress.value);
    const hidden = covering > 0.22;
    return {
      opacity: hidden ? 0 : interpolate(covering, [0, 0.22], [1, 0], Extrapolation.CLAMP),
      display: hidden ? 'none' : 'flex',
    };
  });

  const commitLookKey = useCallback(
    (key: string) => {
      const row = lookCache[key];
      if (row) showResultRow(row, key, { selectProducts: true });
    },
    [lookCache, showResultRow],
  );

  const stageOnOriginal = stageFocus === '__original__' && stageKeys.length >= 2;

  // Кнопка восстановления живёт на самом кадре человека и второй раз на уже
  // восстановленном не показывается. Активна она только тогда, когда на сцене этот
  // самый кадр: на луке восстанавливать нечего.
  const currentPhotoEnhanced = !!personHash && !!enhancedFrom[personHash];
  const showEnhanceBtn = !!personHash && !currentPhotoEnhanced;
  // Сцена показывает кадр по этому же условию плюс фото должно быть на сервере:
  // у удалённого фото адрес в состоянии остаётся, а показывать нечего — тогда сцена
  // рисует заглушку «Загрузите фото». Пустой блок результата — когда это не выполнено,
  // и кнопки в этом случае гасим, а не убираем: панель не прыгает, и видно, что
  // действие доступно, но сейчас ему не к чему.
  const stageHasImage = !!stageImageUri && stageW > 0 && personOnServer && !stageImageBroken;
  const enhanceActive = showEnhanceBtn && stageHasImage && stageFocus === '__original__';
  const compareActive = !!personHash && stageHasImage;

  // Обучение при первом заходе. Цели меряем по факту раскладки: кнопки лежат в
  // портале, чьё положение само вычисляется из измерений сцены.
  const tProduct = useMeasureTarget();
  const tPhoto = useMeasureTarget();
  const tShowcase = useMeasureTarget();
  const tProfile = useMeasureTarget();
  const tCompare = useMeasureTarget();
  const tEnhance = useMeasureTarget();

  const onboardingAvailable = useMemo(
    () => ({
      product: !hideStageProductChrome && !!tProduct.rect,
      photo: !!tPhoto.rect,
      showcase: !!tShowcase.rect,
      profile: !!tProfile.rect,
      compare: !!personHash && !!tCompare.rect,
      enhance: showEnhanceBtn && !currentLookKey && !!tEnhance.rect,
    }),
    [
      currentLookKey,
      hideStageProductChrome,
      personHash,
      showEnhanceBtn,
      tCompare.rect,
      tEnhance.rect,
      tPhoto.rect,
      tProduct.rect,
      tProfile.rect,
      tShowcase.rect,
    ],
  );

  const onboarding = useOnboarding({
    available: onboardingAvailable,
    empty: !personHash && products.length === 0 && stageKeys.length === 0,
    canStart:
      stageFrame.w > 0 &&
      !profileOpen &&
      !showcaseOpen &&
      !cropOpen &&
      !personPickerOpen &&
      !fsOpen &&
      !photoBusy &&
      !tryonBusy &&
      !enhanceBusy,
  });

  /** Обучение на экране: на это время гасим жесты и нажатия под ним. */
  const onboardingActive = !!onboarding.step;

  // Перед каждым шагом перемеряем цели: положение кнопок зависит от сцены,
  // которая к моменту показа могла переехать.
  const onboardingNonce = onboarding.step ? onboarding.remaining : 0;

  const onboardingRect = onboarding.step
    ? {
        product: tProduct.rect,
        photo: tPhoto.rect,
        showcase: tShowcase.rect,
        profile: tProfile.rect,
        compare: tCompare.rect,
        enhance: tEnhance.rect,
      }[onboarding.step.id]
    : null;

  const lookStrip = useLookStripPager({
    keys: stageKeys,
    focusKey: stageKeys.includes(stageFocus) ? stageFocus : stageKeys[0] ?? '',
    width: stageW,
    onCommitKey: commitLookKey,
  });

  const origStrip = useOrigNeighborPager({
    keys: stageKeys,
    width: stageW,
    active: stageOnOriginal,
    onCommitKey: commitLookKey,
  });

  const stagePager = stageOnOriginal ? origStrip : lookStrip;
  // Лента показывается всегда, когда есть хотя бы один лук — так новый лук
  // сразу виден в свёрнутой галерее, а не только при 2+ записях.
  // stageBox.w может быть 0 на первом рендере, но луки уже есть — показываем.
  const stageSwipe = stageKeys.length >= 1;

  // Что показывает «Оригинал»: на восстановленном кадре — версию до восстановления,
  // на луке — то фото, из которого он собран. Лук всегда лежит под своим фото
  // человека, поэтому для лука достаточно текущего personHash.
  const compareHash =
    stageFocus === '__original__' && personHash && enhancedFrom[personHash]
      ? enhancedFrom[personHash]
      : personHash;
  // Фото для удержания «Оригинал»: локальный превью (свежая загрузка) или серверный кадр.
  const holdOriginalUri =
    personPreviewUri || (compareHash ? personImageUrl(compareHash, compareHash.slice(0, 8)) : null);
  useEffect(() => {
    if (holdOriginalUri && /^https?:/i.test(holdOriginalUri)) void Image.prefetch(holdOriginalUri);
  }, [holdOriginalUri]);

  const openFullscreen = useCallback(
    (touchY?: number) => {
      // Не загрузившийся кадр — это пустой блок: фулскрин по нему открывать нечего.
      if (!stageImageUri || stageImageBroken) return;
      stageRef.current?.measureInWindow((x, y, w, h) => {
        if (w <= 0 || h <= 0) return;
        // Панель кнопок лежит поверх кадра и является соседом GestureDetector'а,
        // а не его потомком, поэтому жест тапа отдаётся и по координатам: касание
        // по кнопке «Профиль» давало сразу и кнопку, и фулскрин под ней.
        // Панели считаем её собственную высоту без верхнего отступа — тап над
        // кнопками остаётся тапом по кадру.
        const zone = stageOverlayH.current - STAGE_OVERLAY_PAD_TOP;
        if (showStageGlass && touchY != null && zone > 0 && touchY >= y + h - zone) return;
        setFsOrigin({ x, y, w, h });
        setFsOpen(true);
      });
    },
    [showStageGlass, stageImageBroken, stageImageUri],
  );

  const stageSwipeSV = useSharedValue(stageSwipe ? 1 : 0);
  stageSwipeSV.value = stageSwipe ? 1 : 0;
  const stageOnPan = stagePager.onPan;
  const stageOnPanEnd = stagePager.onPanEnd;

  useEffect(() => {
    galleryOffset.current = 0;
    galleryDrag.stopAnimation();
    Animated.spring(galleryDrag, {
      toValue: 0,
      damping: 28,
      stiffness: 240,
      mass: 0.85,
      useNativeDriver: true,
    }).start();
  }, [activeUid, galleryDrag]);

  const stageGesture = useMemo(() => {
    // На время обучения сцена не должна ловить жесты: тап открывает фулскрин
    // отдельным окном и оказывается поверх оверлея. Щит оверлея работает в
    // системе React-ответчика, а здесь жесты нативные — их гасим отдельно.
    const live = !onboardingActive;
    const pan = Gesture.Pan()
      .enabled(live)
      .maxPointers(1)
      .activeOffsetX([-12, 12])
      .failOffsetY([-14, 14])
      .onUpdate((e) => {
        if (stageSwipeSV.value === 0) return;
        stageOnPan(e.translationX);
      })
      .onEnd((e) => {
        if (stageSwipeSV.value === 0) return;
        stageOnPanEnd(e.translationX, e.translationY);
      });
    const tap = Gesture.Tap()
      .enabled(live)
      .maxDistance(12)
      .onEnd((e) => {
        runOnJS(openFullscreen)(e.absoluteY);
      });
    return Gesture.Exclusive(pan, tap);
  }, [onboardingActive, openFullscreen, stageOnPan, stageOnPanEnd, stageSwipeSV]);

  useEffect(() => {
    // Грузка обычно уже сделана на экране входа — тогда здесь просто не надо
    // второй раз ходить в сеть за одними и теми же данными.
    if (!hydrated) bootstrap();
  }, [bootstrap, hydrated]);

  const ids = store.currentProductIds();
  const ck = ids.length ? comboKey(ids) : '';
  const cached = ck ? lookCache[ck] : null;
  const hasCachedLook = !!(cached?.image_url || cached?.image_base64);
  const personOk = personOnServer;
  const showLookAction = personOk && ids.length > 0;
  // Цена того же лука, что уйдёт на сервер: число вещей × прайс выбранной модели.
  const lookCreditsHint = creditsHint(
    creditsForLook(store.prices, store.modelPrices, store.tryonPrimaryModel, ids.length),
  );
  const slotWarn = slotWarning();

  const openAddMode = useCallback(() => {
    setAddUrl('');
    setAddManualOpen(false);
    setManualLink('');
    setManualImageUri(null);
    setAddMode(true);
  }, [setAddMode]);

  const productSlotOf = useCallback(
    (uid: string) => {
      const p = products.find((x) => x.uid === uid);
      return p ? garmentSlotForProduct(p) : 'other';
    },
    [products],
  );

  const productThumb = useCallback(
    (uid: string) => {
      const p = products.find((x) => x.uid === uid);
      return productDisplayImage(p);
    },
    [products],
  );

  const onProductOpen = useCallback(
    (uid: string) => {
      if (productsGalleryOpen) {
        if (galleryEmbed === 'product' && activeUid === uid) {
          setGalleryEmbed(null);
          return;
        }
        setGalleryEmbed('product');
        openProduct(uid, { expanded: true });
        return;
      }
      openProduct(uid, { toggle: true });
    },
    [activeUid, galleryEmbed, openProduct, productsGalleryOpen],
  );

  const lookThumb = useCallback((key: string) => lookUri(lookCache[key]), [lookCache]);

  const onSelectLook = useCallback(
    (key: string) => {
      const row = lookCache[key];
      if (row) showResultRow(row, key, { selectProducts: true });
    },
    [lookCache, showResultRow],
  );

  const onOpenLook = useCallback(
    (key: string) => {
      const row = lookCache[key];
      if (!row) return;
      showResultRow(row, key, { selectProducts: true });
      setLooksGalleryOpen(false);
      looksProgress.value = 0;
      setFsOrigin(null);
      setFsOpen(true);
    },
    [lookCache, looksProgress, showResultRow],
  );

  const stageUriForKey = useCallback(
    (key: string) => {
      if (key === '__original__') {
        return holdOriginalUri || resolveMediaUrl(stageImageUri) || stageImageUri;
      }
      if (key === stageFocus) {
        return resolveMediaUrl(stageImageUri) || stageImageUri || lookUri(lookCache[key]);
      }
      return lookUri(lookCache[key]);
    },
    [holdOriginalUri, lookCache, stageFocus, stageImageUri],
  );

  const pickManualImage = useCallback(async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.92,
      allowsEditing: false,
    });
    if (res.canceled || !res.assets[0]?.uri) return;
    setManualImageUri(res.assets[0].uri);
  }, []);

  const closeAddPanel = useCallback(() => {
    setAddMode(false);
    setAddManualOpen(false);
    setManualLink('');
    setManualImageUri(null);
  }, [setAddMode]);

  const onProductAdd = useCallback(() => {
    if (productsGalleryOpen) {
      if (galleryEmbed === 'add') {
        closeAddPanel();
        setGalleryEmbed(null);
        return;
      }
      setGalleryEmbed('add');
    }
    openAddMode();
  }, [closeAddPanel, galleryEmbed, openAddMode, productsGalleryOpen]);

  const onProductsOpenChange = useCallback(
    (open: boolean) => {
      setProductsGalleryOpen(open);
      if (!open) {
        setGalleryEmbed(null);
        closeAddPanel();
        closeProductPanel();
      }
    },
    [closeAddPanel, closeProductPanel],
  );

  const dismissProductSheet = useCallback(() => {
    closeAddPanel();
    closeProductPanel();
  }, [closeAddPanel, closeProductPanel]);

  /**
   * Восстановление кадра: 2K или 4K. Результат приходит новым фото человека,
   * поэтому список «свои фото» перечитываем — иначе в выборе фото его не будет.
   */
  const runEnhance = useCallback(
    async (quality: EnhanceQuality) => {
      setEnhanceOpen(false);
      const result = await enhancePerson(quality);
      if (!result) return;
      try {
        setPersons(await fetchPersons());
      } catch {
        /* список перечитается при следующем открытии выбора фото */
      }
    },
    [enhancePerson],
  );

  const enhanceHint = (quality: EnhanceQuality): string => {
    const price = enhancePrices?.[quality];
    return price ? `спишется ${price} кр.` : '';
  };

  /** Цену тарифа читаем свежей: в админке она меняется без обновления приложения. */
  const openEnhanceSheet = useCallback(() => {
    setEnhanceOpen(true);
    void refreshBalance();
  }, [refreshBalance]);

  const openPicker = useCallback(async () => {
    setPersonPickerOpen(true);
    try {
      setPersons(await fetchPersons());
    } catch (e) {
      confirm({
        title: 'Ошибка',
        message: describeError(e),
        buttons: [{ label: 'Понятно' }],
      });
    }
  }, [confirm]);

  const pickNewPhoto = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
      allowsEditing: false,
    });
    if (res.canceled || !res.assets[0]?.uri) return;
    setCropIsNew(true);
    setCropUrl(res.assets[0].uri);
    setCropSource(null);
    setCropOpen(true);
    setPersonPickerOpen(false);
  };

  const openRecrop = async () => {
    if (!personHash) return;
    const bust = Date.now();
    const hash = encodeURIComponent(personHash);
    const candidates = [
      resolveMediaUrl(`/api/person/${hash}/source/image?t=${bust}`),
      personImageUrl(personHash, bust),
    ].filter((u): u is string => !!u);
    let url: string | null = null;
    for (const candidate of candidates) {
      try {
        const r = await fetch(candidate, { cache: 'no-store' });
        if (r.ok) {
          url = candidate;
          break;
        }
      } catch {
        /* next */
      }
    }
    if (!url) {
      confirm({
        title: 'Ошибка',
        message: 'Не удалось загрузить исходник текущего фото',
        buttons: [{ label: 'Понятно' }],
      });
      return;
    }
    setCropIsNew(false);
    setCropUrl(url);
    setCropSource(null);
    setCropOpen(true);
  };

  const active = products.find((p) => p.uid === activeUid);

  // Трасса разбора карточки копится в компоненте и уезжает на сервер целиком:
  // по ней видно, на каком шаге встало — страница, челлендж или разметка.
  const sendTrace = useCallback(
    (marketplace: WebviewMarketplace, trace: CardImportTrace[]) => {
      void sendClientLog(`card-import:${marketplace}`, trace);
    },
    [],
  );

  const onImportedCard = useCallback(
    (card: ImportedCard, trace: CardImportTrace[]) => {
      const url = cardImport?.url;
      setCardImport(null);
      sendTrace(card.marketplace, trace);
      if (!url) return;
      void importNewProduct(url, card).catch((e) => showToast(e));
    },
    [cardImport, importNewProduct, sendTrace],
  );

  const onImportFailed = useCallback(
    (reason: string, trace: CardImportTrace[]) => {
      const marketplace = cardImport?.marketplace ?? 'lamoda';
      const label = MARKETPLACE_LABEL[marketplace];
      setCardImport(null);
      sendTrace(marketplace, trace);
      const lastDiag = String(trace[trace.length - 1]?.lastDiag ?? '');
      showToast(
        reason === 'network'
          ? `${label}: страница не открылась — проверьте связь`
          : reason.startsWith('http:')
            ? `${label} ответил ${reason.slice(5)} — карточку не отдал, добавьте фото вручную`
            : lastDiag.includes('ldjson":0')
              ? `${label}: страница открылась, но разметки товара в ней нет — добавьте фото вручную`
              : `${label} не отдал карточку за 25 секунд — добавьте фото вручную`,
      );
    },
    [cardImport, sendTrace],
  );

  const onResolveCard = useCallback(() => {
    const raw = addUrl.trim();
    if (!raw) return;
    // Из чужого приложения ссылка приходит с текстом вокруг («Смотри, что
    // нашла: https://...») — на разбор уходит только сама ссылка.
    const url = extractProductUrl(raw) ?? raw;
    // Lamoda и Ozon отдают страницу только браузеру: разбираем её WebView.
    const marketplace = webviewMarketplaceFor(url);
    if (marketplace) {
      setCardImport({ url, marketplace });
      return;
    }
    void resolveNewProduct(url);
  }, [addUrl, resolveNewProduct]);

  // «Поделиться» картинкой из галереи: спрашиваем каждый раз, что это такое.
  const onSharedImage = useCallback(
    (uri: string) => {
      confirm({
        title: 'Добавить это изображение как',
        buttons: [
          {
            label: 'новый товар',
            tone: 'primary',
            onPress: () => {
              setAddMode(true);
              setAddManualOpen(true);
              setManualImageUri(uri);
              setManualCategory('other');
            },
          },
          {
            label: 'фотография человека для примерки',
            tone: 'secondary',
            onPress: () => {
              setCropIsNew(true);
              setCropUrl(uri);
              setCropOpen(true);
            },
          },
        ],
      });
    },
    [confirm],
  );

  // Ссылка из шеринга идёт тем же путём, что и вставленная в поле.
  const onSharedCardLink = useCallback((url: string) => {
    const marketplace = webviewMarketplaceFor(url);
    if (marketplace) setCardImport({ url, marketplace });
  }, []);

  useIncomingWbProduct({ onSharedImage, onSharedCardLink });

  const onAddManualChrome = useCallback(async () => {
    if (!manualImageUri) return;
    setManualBusy(true);
    try {
      await addManualProduct(manualImageUri, manualLink.trim(), manualCategory);
      setAddManualOpen(false);
      setManualLink('');
      setManualImageUri(null);
      setGalleryEmbed(null);
    } catch (e) {
      confirm({ title: 'Ошибка', message: describeError(e), buttons: [{ label: 'Понятно' }] });
    } finally {
      setManualBusy(false);
    }
  }, [addManualProduct, confirm, manualImageUri, manualLink]);

  const onTryOnActive = useCallback(() => {
    if (active) void tryOnNow(active.uid);
  }, [active, tryOnNow]);

  const onToggleLookActive = useCallback(() => {
    if (active) toggleLook(active.uid);
  }, [active, toggleLook]);

  const onDeleteActive = useCallback(() => {
    if (!active) return;
    deleteProduct(active.uid);
    setGalleryEmbed(null);
  }, [active, deleteProduct]);

  const onToggleTitleActive = useCallback(() => {
    if (active) openProduct(active.uid, { toggle: true });
  }, [active, openProduct]);

  const onSelectImageActive = useCallback(
    (url: string) => {
      if (active) selectProductImage(active.uid, url);
    },
    [active, selectProductImage],
  );

  if (!hydrated) {
    return (
      <View style={styles.root}>
        <AppBackground />
        <View style={styles.boot}>
          <Text style={styles.meta}>Загрузка…</Text>
        </View>
      </View>
    );
  }

  const hasLooksBar = Object.keys(lookCache).length > 0;

  return (
    <View style={styles.root}>
      <BlurTargetLayer style={styles.blurTarget}>
      <AppBackground />
      {/* Пока открыт шит профиля, содержимое экрана выключаем из обработки касаний:
          жесты ленты и кадра идут нативным путём через gesture-handler и иначе
          иногда достаются блоку результата — тап открывал кадр в фулскрине
          вместо закрытия меню. Шит живёт соседом SafeAreaView, поэтому работает. */}
      <SafeAreaView
        style={styles.safe}
        edges={['top', 'left', 'right']}
        pointerEvents={profileOpen ? 'none' : 'auto'}>
      <View style={[styles.page, { maxWidth: containerW, paddingBottom: bottomInset + 4 }]}>
        <View style={[styles.productsChrome, styles.productsChromeFullBleed]}>
          <View style={[styles.productUnified, showProductSheet && styles.productUnifiedOpen]}>
            <Reanimated.View
              pointerEvents="none"
              style={[styles.productChromeBg, chromeClipStyle]}>
              <AppSheetBackground style={{ height: productChromeBgImageH }} />
            </Reanimated.View>
            <View
              style={[styles.card, showProductSheet && styles.cardOpen]}
              onLayout={(e) => {
                const h = Math.ceil(e.nativeEvent.layout.height);
                if (h > 0 && h !== productCardH) setProductCardH(h);
              }}>
            {/* Лента товаров рисуется в ProductsExpandBlock поверх этого места. */}
            <View style={{ height: PRODUCTS_STRIP_H }} />
            {slotWarn ? <Text style={styles.slotWarn}>{slotWarn}</Text> : null}
          </View>
          <Reanimated.View
            style={[styles.productSheetWrap, sheetClipStyle]}
            pointerEvents={showProductSheet ? 'auto' : 'none'}
            accessibilityElementsHidden={!showProductSheet}
            importantForAccessibility={showProductSheet ? 'auto' : 'no-hide-descendants'}>
            <View
              style={styles.sheetBody}
              onLayout={(e) => {
                const h = Math.ceil(e.nativeEvent.layout.height);
                if (h > 0 && h !== productSheetBodyH) setProductSheetBodyH(h);
              }}>
            <ProductSheetFields
              compact={false}
              addMode={addMode}
              active={active}
              addUrl={addUrl}
              setAddUrl={setAddUrl}
              addManualOpen={addManualOpen}
              setAddManualOpen={setAddManualOpen}
              manualLink={manualLink}
              manualCategory={manualCategory}
              setManualCategory={setManualCategory}
              onPickCategory={(slot) => void setProductCategory(active?.uid ?? '', slot)}
              setManualLink={setManualLink}
              manualImageUri={manualImageUri}
              manualBusy={manualBusy}
              lookSelected={lookSelected}
              tryonBusy={tryonBusy}
              galleryPan={galleryPan}
              galleryW={galleryW}
              galleryContentW={galleryContentW}
              galleryDrag={galleryDrag}
              showScroll={showProductSheet}
              onPickManual={pickManualImage}
              onResolveCard={onResolveCard}
              onCancelAdd={closeAddPanel}
              onAddManual={onAddManualChrome}
              onTryOn={onTryOnActive}
              onToggleLook={onToggleLookActive}
              onDelete={onDeleteActive}
              onToggleTitle={onToggleTitleActive}
              onSelectImage={onSelectImageActive}
              prices={store.prices}
              modelPrices={store.modelPrices}
              model={store.tryonPrimaryModel}
              credits={store.credits}
            />
            </View>
          </Reanimated.View>
          </View>
        </View>

        <View style={styles.tryonSection}>
          <View
            ref={stageRef}
            onLayout={syncStageChromeFrame}
            style={[styles.stage, { minHeight: stageMin }]}>
            <GestureDetector gesture={stageGesture}>
              <View
                style={{ flex: 1, overflow: 'hidden' }}
                collapsable={false}
                onLayout={(e) => {
                  const { width: w, height: h } = e.nativeEvent.layout;
                  setStageBox((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
                }}>
                {stageImageUri && stageW > 0 ? (
                  stageSwipe ? (
                    <LookStripRow
                      stripKeys={stagePager.stripKeys}
                      focusIndex={stagePager.focusIndex}
                      width={stageW}
                      height={stageBox.h || stageMin}
                      drag={stagePager.drag}
                      uriForKey={stageUriForKey}
                    />
                  ) : (
                    <Image
                      source={{ uri: resolveMediaUrl(stageImageUri) || stageImageUri }}
                      style={{ width: stageW, height: stageBox.h || stageMin }}
                      contentFit="contain"
                      onError={() => setStageImageBroken(true)}
                    />
                  )
                ) : (
                  <View style={styles.placeholderWrap}>
                    {stageImageUri && personOk ? (
                      <Text style={styles.placeholder}>Загрузка кадра...</Text>
                    ) : (
                      <>
                        <Text style={styles.placeholderTitle}>Загрузите фото</Text>
                        <Text style={styles.placeholderHint}>
                          Лучше всего работает кадр в полный рост, где фигура видна целиком: тогда
                          в один лук собирается больше вещей. Одежда на фото должна быть облегающей —
                          так примеряемый образ садится точнее, а лишние слои не мешают.
                        </Text>
                      </>
                    )}
                  </View>
                )}
              </View>
            </GestureDetector>
            {holdOriginalActive && holdOriginalUri ? (
              <Image
                source={{ uri: holdOriginalUri }}
                style={StyleSheet.absoluteFill}
                contentFit="contain"
                pointerEvents="none"
              />
            ) : null}
            {tryonMsg ? (
              <View style={styles.stageMsg} pointerEvents="none">
                <Text
                  style={[
                    styles.chip,
                    tryonMsgKind === 'err' && styles.chipErr,
                    tryonMsgKind === 'warn' && styles.chipWarn,
                  ]}>
                  {tryonMsg}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Место под ленту луков: сами иконки живут в разворачивающемся блоке. */}
          {hasLooksBar ? <View style={{ height: LOOKS_STRIP_H }} /> : null}
        </View>

        <Reanimated.View
          style={[styles.sheetBackdrop, backdropStyle]}
          pointerEvents={showProductSheet ? 'auto' : 'none'}
          accessibilityElementsHidden={!showProductSheet}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={dismissProductSheet}
            accessibilityRole="button"
            accessibilityLabel="Закрыть панель товара"
          />
        </Reanimated.View>

      </View>

      <ProductsExpandBlock
        products={products}
        lookSelected={lookSelected}
        activeUid={addMode ? null : activeUid}
        dimAll={dimProductsForAdd}
        dimOthers={(showProductSheet && !addMode) || galleryEmbed === 'product'}
        slotOf={productSlotOf}
        uriFor={productThumb}
        maxH={Math.max(240, height - insets.top)}
        topInset={insets.top}
        bottomPad={bottomInset + 4}
        expanded={productsGalleryOpen}
        addMode={addMode}
        progress={productsProgress}
        conceal={looksProgress}
        embedAfterUid={galleryEmbed === 'add' ? null : galleryEmbed === 'product' ? activeUid : undefined}
        embed={
          productsGalleryOpen && galleryEmbed ? (
            <ProductSheetFields
              compact
              addMode={galleryEmbed === 'add'}
              active={galleryEmbed === 'product' ? active : undefined}
              addUrl={addUrl}
              setAddUrl={setAddUrl}
              addManualOpen={addManualOpen}
              setAddManualOpen={setAddManualOpen}
              manualLink={manualLink}
              manualCategory={manualCategory}
              setManualCategory={setManualCategory}
              onPickCategory={(slot) => void setProductCategory(active?.uid ?? '', slot)}
              setManualLink={setManualLink}
              manualImageUri={manualImageUri}
              manualBusy={manualBusy}
              lookSelected={lookSelected}
              tryonBusy={tryonBusy}
              galleryPan={galleryPan}
              galleryW={galleryW}
              galleryContentW={galleryContentW}
              galleryDrag={galleryDrag}
              showScroll={false}
              onPickManual={pickManualImage}
              onResolveCard={async () => {
                await resolveNewProduct(addUrl.trim());
                const uid = usePrimerkaStore.getState().activeUid;
                if (uid) openProduct(uid, { expanded: true });
                setGalleryEmbed('product');
              }}
              onCancelAdd={() => {
                closeAddPanel();
                setGalleryEmbed(null);
              }}
              onAddManual={async () => {
                if (!manualImageUri) return;
                setManualBusy(true);
                try {
                  await addManualProduct(manualImageUri, manualLink.trim());
                  setAddManualOpen(false);
                  setManualLink('');
                  setManualImageUri(null);
                  const uid = usePrimerkaStore.getState().activeUid;
                  if (uid) openProduct(uid, { expanded: true });
                  setGalleryEmbed('product');
                } catch (e) {
                  confirm({ title: 'Ошибка', message: describeError(e), buttons: [{ label: 'Понятно' }] });
                } finally {
                  setManualBusy(false);
                }
              }}
              onTryOn={() => active && tryOnNow(active.uid)}
              onToggleLook={() => active && toggleLook(active.uid)}
              onDelete={() => {
                if (!active) return;
                deleteProduct(active.uid);
                setGalleryEmbed(null);
              }}
              onToggleTitle={() => {
                setGalleryEmbed(null);
              }}
              onSelectImage={(url) => active && selectProductImage(active.uid, url)}
              prices={store.prices}
              modelPrices={store.modelPrices}
              model={store.tryonPrimaryModel}
              credits={store.credits}
            />
          ) : null
        }
        onOpenProduct={onProductOpen}
        onToggleLook={toggleLook}
        onAddProduct={onProductAdd}
        onOpenChange={onProductsOpenChange}
      />

      {hasLooksBar && !panelOpen ? (
        <LooksExpandBlock
          expanded={looksGalleryOpen}
          progress={looksProgress}
          conceal={productsProgress}
          onOpenChange={setLooksGalleryOpen}
          keys={stageKeys}
          focusKey={stageFocus}
          uriForKey={lookThumb}
          maxH={Math.max(240, height - insets.top)}
          bottomPad={bottomInset + 4}
          onSelectLook={onSelectLook}
          onOpenLook={onOpenLook}
        />
      ) : null}

      <StageFullscreen
        visible={fsOpen}
        origin={fsOrigin}
        width={width}
        height={height}
        topInset={insets.top}
        bottomInset={bottomInset}
        stageFocus={stageFocus}
        currentUri={resolveMediaUrl(stageImageUri) || stageImageUri}
        lookCache={lookCache}
        holdUri={holdOriginalUri}
        onHoldOriginal={setHoldOriginal}
        onDeleteLook={() => confirmDeleteCurrentLook(() => setFsOpen(false))}
        onClose={() => setFsOpen(false)}
        onCommitLook={(key) => {
          const row = lookCache[key];
          if (row) showResultRow(row, key, { selectProducts: true });
        }}
      />

      <CropModal
        visible={cropOpen}
        imageUrl={cropUrl}
        sourceBlob={cropSource}
        onClose={() => {
          setCropOpen(false);
          setCropUrl(null);
          setCropSource(null);
        }}
        onConfirm={async (r) => {
          setCropOpen(false);
          // Новый кадр появляется в блоке результата только после ответа сервера,
          // до этого там прежнее фото — держим лоадер на всё время. И ещё ждём
          // предзагрузку картинки: адрес у неё новый (с версией содержимого),
          // и без этого блок на секунду показал бы пустоту.
          setPhotoBusy('готовим кадр');
          try {
            const next = await applyCroppedUpload(r.croppedBlob, r.sourceBlob, cropIsNew, {
              previewUri: r.previewUri,
              sourceUri: r.sourceUri,
            });
            if (next) {
              // Промах предзагрузки — не ошибка: кадр покажется, просто с задержкой.
              await Image.prefetch(resolveMediaUrl(next) || next).catch(() => false);
            }
          } catch (e) {
            console.warn('primerka: crop confirm failed', e);
            confirm({ title: 'Ошибка', message: describeError(e), buttons: [{ label: 'Понятно' }] });
          } finally {
            setPhotoBusy(null);
          }
        }}
      />
    </SafeAreaView>
      </BlurTargetLayer>
      {stageFrame.w > 0 && !profileOpen && !showcaseOpen ? (
        <View
          pointerEvents="box-none"
          style={[
            styles.stageChromePortal,
            {
              left: stageFrame.x,
              top: stageFrame.y,
              width: stageFrame.w,
              height: stageFrame.h,
            },
          ]}>
          {!hideStageProductChrome ? (
            <Reanimated.View style={[styles.stageAdd, stageChromeStyle]} pointerEvents="box-none">
              <MeasuredTarget onMeasure={tProduct.onMeasure} nonce={onboardingNonce}>
                <GlassBtn
                  image={require('@/assets/images/shirt-add-icon.png')}
                  accessibilityLabel="Добавить новый товар"
                  onPress={onProductAdd}
                />
              </MeasuredTarget>
            </Reanimated.View>
          ) : null}
          {showLookAction && !hideStageProductChrome ? (
            <Reanimated.View style={[styles.stageAction, stageChromeStyle]} pointerEvents="box-none">
              {hasCachedLook ? (
                <GlassBtn
                  label="Перегенерировать"
                  hint={lookCreditsHint}
                  disabled={tryonBusy}
                  onPress={() => setRegenOpen(true)}
                />
              ) : (
                <GlassBtn
                  label="Примерить"
                  hint={lookCreditsHint}
                  iridescent
                  disabled={tryonBusy}
                  onPress={() => runTryonRequest()}
                />
              )}
            </Reanimated.View>
          ) : null}
          <View
            style={[styles.stageOverlay, panelOpen && styles.stageOverlayHidden]}
            onLayout={(e) => {
              stageOverlayH.current = e.nativeEvent.layout.height;
            }}
            pointerEvents={panelOpen ? 'none' : 'box-none'}>
            <Reanimated.View style={stageChromeStyle} pointerEvents="box-none">
              <View style={styles.stageTextRow}>
                {tryonFailComboKey === ck && tryonFailKind === 'moderation' && !hasCachedLook ? (
                  <>
                    <GlassBtn
                      label="Попробовать ещё раз"
                      disabled={tryonBusy}
                      onPress={() =>
                        runTryonRequest({ model: tryonPrimaryModel, bypassCache: true })
                      }
                    />
                    <GlassBtn
                      label={`Попробовать через ${tryonModelLabel(tryonAltModel, tryonModelCatalog)}`}
                      disabled={tryonBusy}
                      onPress={() => runTryonRequest({ model: tryonAltModel, bypassCache: true })}
                    />
                  </>
                ) : null}
              </View>
              <View style={styles.stageIcons}>
                <MeasuredTarget onMeasure={tPhoto.onMeasure} nonce={onboardingNonce}>
                  <GlassIconBtn label="Выбрать фото" icon="camera-outline" plus onPress={openPicker} />
                </MeasuredTarget>
                {personHash ? (
                  <MeasuredTarget onMeasure={tCompare.onMeasure} nonce={onboardingNonce}>
                    <GlassIconBtn
                      label="Оригинал"
                      icon="images-outline"
                      disabled={!compareActive}
                      onPressIn={() => setHoldOriginal(true)}
                      onPressOut={() => setHoldOriginal(false)}
                    />
                  </MeasuredTarget>
                ) : null}
                {/* На луке улучшать нечего, поэтому здесь кнопку именно убираем,
                    а не гасим: лук висит подолгу, и погашенная кнопка мозолила бы
                    глаз. Признак «на сцене лук» берём тот же, что у остальных
                    кнопок лука, — currentLookKey. В пустом блоке по-прежнему
                    гасим: там панель не должна прыгать. */}
                {showEnhanceBtn && !currentLookKey ? (
                  <MeasuredTarget onMeasure={tEnhance.onMeasure} nonce={onboardingNonce}>
                    <GlassIconBtn
                      label="Качество камеры"
                      icon="sparkles-outline"
                      disabled={!enhanceActive || tryonBusy || enhanceBusy !== null}
                      onPress={openEnhanceSheet}
                    />
                  </MeasuredTarget>
                ) : null}
                {currentLookKey ? (
                  <GlassIconBtn
                    label={currentLookPublic ? 'Снять с выставки' : 'На выставку'}
                    icon={currentLookPublic ? 'checkmark-circle-outline' : 'globe-outline'}
                    onPress={() => void toggleShowcase()}
                  />
                ) : null}
                {stageFocus !== '__original__' && lookCache[stageFocus] ? (
                  <GlassIconBtn
                    label="Удалить лук"
                    icon="trash-outline"
                    danger
                    onPress={() => confirmDeleteCurrentLook()}
                  />
                ) : null}
                <MeasuredTarget onMeasure={tShowcase.onMeasure} nonce={onboardingNonce}>
                  <GlassIconBtn
                    label="Выставка"
                    icon="grid-outline"
                    onPress={() => setShowcaseOpen(true)}
                  />
                </MeasuredTarget>
                <MeasuredTarget onMeasure={tProfile.onMeasure} nonce={onboardingNonce}>
                  <GlassIconBtn
                    label="Профиль"
                    icon="person-outline"
                    dot={supportUnread > 0}
                    onPress={() => {
                      setProfileStart('menu');
                      setProfileOpen(true);
                    }}
                  />
                </MeasuredTarget>
              </View>
            </Reanimated.View>
          </View>
        </View>
      ) : null}
      <Modal visible={regenOpen} transparent animationType="fade" statusBarTranslucent>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setRegenOpen(false)} />
          <FrostedSurface borderRadius={16} intensity={42} style={styles.modalPanel}>
            <Text style={[styles.modalTitle, styles.modalTitleLight]}>Перегенерировать лук</Text>
            <TextInput
              style={[styles.input, { minHeight: 88 }]}
              multiline
              placeholder="Дополнение к промпту (англ.)"
              placeholderTextColor={primerkaColors.placeholderOnLight}
              value={regenExtra}
              onChangeText={setRegenExtra}
            />
            <View style={styles.btnRow}>
              <Btn
                fill
                small
                label="Перегенерировать"
                hint={lookCreditsHint}
                onPress={() => {
                  setRegenOpen(false);
                  runTryonRequest({ bypassCache: true, promptExtra: regenExtra });
                  setRegenExtra('');
                }}
              />
              <Btn fill small label="Отмена" secondary onPress={() => setRegenOpen(false)} />
            </View>
          </FrostedSurface>
        </View>
      </Modal>
      <Modal visible={enhanceOpen} transparent animationType="fade" statusBarTranslucent>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setEnhanceOpen(false)} />
          <FrostedSurface borderRadius={16} intensity={42} style={styles.modalPanel}>
            <Text style={[styles.modalTitle, styles.modalTitleLight]}>Качество камеры</Text>
            <Text style={styles.enhanceText}>
              Уберём шум и смазы, вернём ткань и кожу — кадр станет как с зеркальной камеры.
              Поза, взгляд и одежда останутся прежними. Готовое фото появится в «своих фото».
            </Text>
            <View style={styles.btnRow}>
              <Btn
                fill
                small
                label="2K"
                hint={enhanceHint('2k')}
                disabled={enhanceBusy !== null}
                onPress={() => void runEnhance('2k')}
              />
              <Btn
                fill
                small
                label="4K"
                hint={enhanceHint('4k')}
                disabled={enhanceBusy !== null}
                onPress={() => void runEnhance('4k')}
              />
            </View>
            <View style={styles.btnRow}>
              <Btn fill small label="Отмена" secondary onPress={() => setEnhanceOpen(false)} />
            </View>
          </FrostedSurface>
        </View>
      </Modal>
      <Modal visible={personPickerOpen} transparent animationType="fade" statusBarTranslucent>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setPersonPickerOpen(false)} />
          <FrostedSurface borderRadius={16} intensity={42} style={styles.modalPanel}>
            <Text style={[styles.modalTitle, styles.modalTitleLight]}>Выберите фото</Text>
            <View style={styles.personGrid}>
              {persons.map((p) => (
                <View key={p.person_hash} style={styles.personCell}>
                  <Pressable
                    style={[styles.personItem, p.person_hash === personHash && styles.personCurrent]}
                    onPress={async () => {
                      setPersonPickerOpen(false);
                      await activatePerson(p.person_hash);
                    }}>
                    <Image
                      source={{ uri: personImageUrl(p.person_hash, p.person_hash.slice(0, 8)) }}
                      style={styles.personThumb}
                    />
                    {p.enhanced ? (
                      <View style={styles.personBadge}>
                        <Text style={styles.personBadgeText}>улучшено</Text>
                      </View>
                    ) : null}
                    <Text style={styles.personCap}>
                      {p.cached_combos ? `${p.cached_combos} лук.` : 'без луков'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={styles.personDel}
                    onPress={() => {
                      const warn = p.cached_combos
                        ? `Удалить фото и ${p.cached_combos} лук.?`
                        : 'Удалить фото?';
                      // Сначала закрываем выбор фото: шит подтверждения и модалка —
                      // разные окна, и на Android модалка перекрывала шит, отчего
                      // казалось, что «Удалить» не срабатывает, а шит не уходит.
                      setPersonPickerOpen(false);
                      confirm({
                        title: 'Удаление',
                        message: warn,
                        buttons: [
                          { label: 'Отмена', tone: 'secondary' },
                          {
                            label: 'Удалить',
                            tone: 'danger',
                            onPress: () => {
                              void (async () => {
                                const hash = p.person_hash;
                                // Из списка убираем сразу: перезагрузка не нужна.
                                setPersons((prev) => prev.filter((x) => x.person_hash !== hash));
                                // Удаление идёт по сети, а сцена очищается только после
                                // ответа сервера — до этого в блоке результата ещё фото.
                                setPhotoBusy('удаляем фото');
                                try {
                                  await deleteSavedPerson(hash);
                                } catch (e) {
                                  // Раньше ошибка проглатывалась: ни фото, ни список
                                  // не менялись, и всё выглядело «залипшим».
                                  showToast(e);
                                }
                                try {
                                  setPersons(await fetchPersons());
                                } catch {
                                  /* список уже обновлён локально */
                                } finally {
                                  setPhotoBusy(null);
                                }
                                setPersonPickerOpen(true);
                              })();
                            },
                          },
                        ],
                      });
                    }}>
                    <Text style={styles.personDelText}>×</Text>
                  </Pressable>
                </View>
              ))}
            </View>
            <View style={styles.btnRow}>
              <Btn accent label="Загрузить новое" onPress={pickNewPhoto} />
              <Btn fill label="Закрыть" secondary onPress={() => setPersonPickerOpen(false)} />
            </View>
          </FrostedSurface>
        </View>
      </Modal>
      {/* Рендерим всегда: когда обучение кончается, оверлей сам доигрывает
          затухание и снимается с экрана. */}
      <OnboardingSpotlight
        step={onboarding.step}
        rect={onboardingRect}
        remaining={onboarding.remaining}
        screen={{ w: width, h: height }}
        safeTop={insets.top}
        onNext={onboarding.next}
        onSkip={onboarding.skip}
      />
      <FullscreenLoader visible={photoBusy !== null} label={photoBusy ?? ''} />
      <FullscreenLoader
        visible={enhanceBusy !== null}
        label={`доводим кадр до качества камеры · ${enhanceBusy ?? ''}`}
        hint="Это дольше примерки: кадр восстанавливается целиком."
      />
      <FullscreenLoader
        visible={tryonBusy}
        label={
          store.tryonRetryModel
            ? `пробуем через ${tryonModelLabel(store.tryonRetryModel, store.tryonModelCatalog)}`
            : 'идет примерка'
        }
        hint={
          store.tryonRetryModel
            ? 'Первая попытка не удалась. Возможно откровенное нижнее белье или купальник.'
            : undefined
        }
      />
      <FullscreenLoader
        visible={cardImport !== null}
        label={cardImport ? `получаем товар · ${MARKETPLACE_LABEL[cardImport.marketplace]}` : 'получаем товар'}
      />
      {cardImport ? (
        <CardImportWebView
          url={cardImport.url}
          marketplace={cardImport.marketplace}
          timeoutMs={25_000}
          onCard={onImportedCard}
          onError={onImportFailed}
        />
      ) : null}
      <Modal
        visible={showcaseOpen}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => {
          const step = showcaseBack.current;
          if (step) step();
          else setShowcaseOpen(false);
        }}>
        <ShowcaseScreen onClose={() => setShowcaseOpen(false)} backRef={showcaseBack} />
      </Modal>
      {/* Шит профиля: меню и все разделы (баланс, приглашение, поддержка,
          настройки) внутри одного стекла. Шит сосед SafeAreaView: нужен
          полный экран, чтобы под стеклом оказался кадр примерки. */}
      <ProfileSheet
        visible={profileOpen}
        startSection={profileStart}
        onClose={() => setProfileOpen(false)}
        onReplayOnboarding={() => {
          // Обучение показывается только вне модалок, поэтому профиль закрываем.
          onboarding.repeat();
          setProfileOpen(false);
        }}
        onSignOut={onSignOut}
        supportUnread={supportUnread}
        account={accountPhone}
        onUnreadChange={setSupportUnread}
        onDeleteAccount={() => {
          confirm({
            title: 'Удалить профиль?',
            message:
              'Вход в аккаунт закроется на всех устройствах, и войти снова не получится. Данные (луки, товары, баланс) останутся на сервере — вернуть доступ сможет только поддержка.',
            buttons: [
              { label: 'Отмена', tone: 'secondary' },
              {
                label: 'Удалить профиль',
                tone: 'danger',
                onPress: () => void onDeleteAccount(),
              },
            ],
          });
        }}
        onResetData={() => {
          void (async () => {
            const { removed } = await resetAccountLocalData();
            usePrimerkaStore.getState().resetUserData();
            await usePrimerkaStore.getState().bootstrap();
            showToast(`Локальные данные очищены (ключей: ${removed.length})`);
          })();
        }}
      />
      <ConfirmSheetMount />
    </View>
  );
}

type StageRect = { x: number; y: number; w: number; h: number };

const fsEase = Easing.bezier(0.2, 0.85, 0.22, 1);

function lookUri(row?: LookCacheRow | null): string | null {
  if (!row) return null;
  // Пробуем по порядку: локальный файл → серверный URL → base64.
  if (row.image_url) {
    const resolved = resolveMediaUrl(row.image_url);
    if (resolved) return resolved;
  }
  if (row.remote_url) return row.remote_url;
  if (row.image_base64) return `data:image/jpeg;base64,${row.image_base64}`;
  return null;
}

function sortedLookKeys(cache: Record<string, LookCacheRow>): string[] {
  return Object.keys(cache)
    .filter((k) => !!lookUri(cache[k]))
    .sort();
}

function StageFullscreen({
  visible,
  origin,
  width,
  height,
  topInset,
  bottomInset,
  stageFocus,
  currentUri,
  lookCache,
  holdUri,
  onHoldOriginal,
  onDeleteLook,
  onClose,
  onCommitLook,
}: {
  visible: boolean;
  origin: StageRect | null;
  width: number;
  height: number;
  topInset: number;
  bottomInset: number;
  stageFocus: string;
  currentUri: string | null;
  lookCache: Record<string, LookCacheRow>;
  holdUri: string | null;
  onHoldOriginal: (active: boolean) => void;
  onDeleteLook: () => void;
  onClose: () => void;
  onCommitLook: (key: string) => void;
}) {
  const zoomX = useRef(new Animated.Value(1)).current;
  const zoomY = useRef(new Animated.Value(1)).current;
  const zoomTx = useRef(new Animated.Value(0)).current;
  const zoomTy = useRef(new Animated.Value(0)).current;
  const wasVisible = useRef(false);
  const [holding, setHolding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fsConfirm, setFsConfirm] = useState<ConfirmOptions | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinchScale = useSharedValue(1);
  const pinchSaved = useSharedValue(1);
  const pinchX = useSharedValue(0);
  const pinchY = useSharedValue(0);
  const pinchSavedX = useSharedValue(0);
  const pinchSavedY = useSharedValue(0);
  const pinching = useSharedValue(false);
  const keys = useMemo(() => sortedLookKeys(lookCache), [lookCache]);
  const focusKey = keys.includes(stageFocus) ? stageFocus : keys[0] ?? '';

  const strip = useLookStripPager({
    keys,
    focusKey,
    width,
    onCommitKey: onCommitLook,
  });

  const resetPinch = useCallback(() => {
    pinchScale.value = 1;
    pinchSaved.value = 1;
    pinchX.value = 0;
    pinchY.value = 0;
    pinchSavedX.value = 0;
    pinchSavedY.value = 0;
    pinching.value = false;
  }, [pinchSaved, pinchSavedX, pinchSavedY, pinchScale, pinchX, pinchY, pinching]);

  useLayoutEffect(() => {
    if (visible && !wasVisible.current) {
      resetPinch();
    }
    wasVisible.current = visible;
  }, [visible, resetPinch]);

  const placeAtOrigin = useCallback(
    (rect: StageRect) => {
      const sx = rect.w / width;
      const sy = rect.h / height;
      const dx = rect.x + rect.w / 2 - width / 2;
      const dy = rect.y + rect.h / 2 - height / 2;
      zoomX.setValue(sx);
      zoomY.setValue(sy);
      zoomTx.setValue(dx);
      zoomTy.setValue(dy);
      return { sx, sy, dx, dy };
    },
    [height, width, zoomTx, zoomTy, zoomX, zoomY],
  );

  useLayoutEffect(() => {
    if (!visible) return;
    if (!origin) {
      // Открытие без стартового прямоугольника (например, из галереи):
      // сбрасываем зум в нейтраль — иначе остаются масштабы прошлой
      // анимации и изображение открывается в неправильных пропорциях.
      zoomX.setValue(1);
      zoomY.setValue(1);
      zoomTx.setValue(0);
      zoomTy.setValue(0);
      return;
    }
    placeAtOrigin(origin);
    Animated.parallel([
      Animated.timing(zoomX, { toValue: 1, duration: 360, easing: fsEase, useNativeDriver: true }),
      Animated.timing(zoomY, { toValue: 1, duration: 360, easing: fsEase, useNativeDriver: true }),
      Animated.timing(zoomTx, { toValue: 0, duration: 360, easing: fsEase, useNativeDriver: true }),
      Animated.timing(zoomTy, { toValue: 0, duration: 360, easing: fsEase, useNativeDriver: true }),
    ]).start();
  }, [visible, origin, placeAtOrigin, zoomTx, zoomTy, zoomX, zoomY]);

  const closeAnimated = useCallback(() => {
    resetPinch();
    onClose();
  }, [onClose, resetPinch]);

  // Общая подготовка для галереи и шеринга: источник бывает любым — файл,
  // http с сервера, data: из локального кэша, — поэтому сначала превращаем его
  // в обычный локальный файл тем же приёмом, что и кроп: manipulateAsync
  // принимает все три формата.
  const ensureLocalFile = useCallback(async () => {
    if (!currentUri) throw new Error('нет изображения для отправки');
    const src = resolveMediaUrl(currentUri) || currentUri;
    const local = await manipulateAsync(src, [], { compress: 0.95, format: SaveFormat.JPEG });
    return local.uri;
  }, [currentUri]);

  // Сообщение внутри модалки: тост из корня приложения под полноэкранным
  // просмотром не виден (это отдельное окно на iOS и диалог на Android).
  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2600);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  // Запись в фотоальбом — новый API Expo: Asset.create под writeOnly-грант.
  const saveToGallery = useCallback(async () => {
    if (saving || !currentUri) return;
    setSaving(true);
    try {
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (!perm.granted) {
        setFsConfirm({
          title: 'Нет доступа к галерее',
          message:
            'Разрешите приложению запись в фотоальбом в настройках устройства — иначе лук не сохранится.',
          buttons: [{ label: 'Понятно' }],
        });
        return;
      }
      const uri = await ensureLocalFile();
      try {
        await MediaLibrary.Asset.create(uri);
      } catch (newApiError) {
        // Новый API местами требует полного доступа к фотоальбому; старый путь
        // пишет по add-only-разрешению (iOS 11+), поэтому он идёт вторым.
        try {
          await saveToLibraryLegacy(uri);
        } catch (legacyError) {
          throw new Error(`${describeError(newApiError)} / ${describeError(legacyError)}`);
        }
      }
      showNotice('Сохранено в галерею');
    } catch (e) {
      setFsConfirm({
        title: 'Не удалось сохранить',
        message: describeError(e),
        buttons: [{ label: 'Понятно' }],
      });
    } finally {
      setSaving(false);
    }
  }, [currentUri, ensureLocalFile, saving, showNotice]);

  // Системный лист «поделиться» с самим файлом: получатель видит картинку,
  // а не ссылку на сервер.
  const shareLook = useCallback(async () => {
    if (sharing || !currentUri) return;
    setSharing(true);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        showToast('Поделиться на этом устройстве недоступно');
        return;
      }
      await Sharing.shareAsync(await ensureLocalFile(), {
        mimeType: 'image/jpeg',
        UTI: 'public.jpeg',
        dialogTitle: 'Поделиться луком',
      });
    } catch (e) {
      showToast(e);
    } finally {
      setSharing(false);
    }
  }, [currentUri, ensureLocalFile, sharing]);

  const stripOnPan = strip.onPan;
  const stripOnPanEnd = strip.onPanEnd;

  const pinchStyle = useAnimatedStyle(() => ({
    flex: 1,
    transform: [{ translateX: pinchX.value }, { translateY: pinchY.value }, { scale: pinchScale.value }],
  }));

  const gesture = useMemo(() => {
    const pinch = Gesture.Pinch()
      .onBegin(() => {
        pinching.value = true;
      })
      .onUpdate((e) => {
        pinchScale.value = Math.min(5, Math.max(1, pinchSaved.value * e.scale));
      })
      .onEnd(() => {
        if (pinchScale.value <= 1.05) {
          pinchScale.value = 1;
          pinchX.value = 0;
          pinchY.value = 0;
          pinchSaved.value = 1;
          pinchSavedX.value = 0;
          pinchSavedY.value = 0;
        } else {
          pinchSaved.value = pinchScale.value;
        }
      })
      .onFinalize(() => {
        pinching.value = false;
      });
    const pan = Gesture.Pan()
      .maxPointers(1)
      .onUpdate((e) => {
        if (pinching.value || pinchScale.value > 1.05) {
          pinchX.value = pinchSavedX.value + e.translationX;
          pinchY.value = pinchSavedY.value + e.translationY;
          return;
        }
        stripOnPan(e.translationX);
      })
      .onEnd((e) => {
        if (pinchScale.value > 1.05) {
          pinchSavedX.value = pinchX.value;
          pinchSavedY.value = pinchY.value;
          return;
        }
        stripOnPanEnd(e.translationX, e.translationY);
      });
    const tap = Gesture.Tap()
      .maxDistance(14)
      .onEnd(() => {
        if (pinchScale.value > 1.05) {
          pinchScale.value = 1;
          pinchX.value = 0;
          pinchY.value = 0;
          pinchSaved.value = 1;
          pinchSavedX.value = 0;
          pinchSavedY.value = 0;
          return;
        }
        runOnJS(closeAnimated)();
      });
    return Gesture.Simultaneous(pinch, Gesture.Exclusive(pan, tap));
  }, [
    closeAnimated,
    stripOnPan,
    stripOnPanEnd,
    pinchSaved,
    pinchSavedX,
    pinchSavedY,
    pinchScale,
    pinchX,
    pinchY,
    pinching,
  ]);

  if (!currentUri) return null;

  return (
    <Modal visible={visible} animationType="none" statusBarTranslucent onRequestClose={closeAnimated}>
      <BlurTargetProvider>
      <GestureHandlerRootView style={styles.fsRoot}>
        <BlurTargetLayer style={styles.fsRoot}>
        <GestureDetector gesture={gesture}>
          <View style={styles.fsRoot}>
        <Animated.View
          style={{
            flex: 1,
            transform: [{ scaleX: zoomX }, { scaleY: zoomY }, { translateX: zoomTx }, { translateY: zoomTy }],
          }}>
          <Reanimated.View style={pinchStyle}>
            {keys.length ? (
              <LookStripRow
                stripKeys={strip.stripKeys}
                focusIndex={strip.focusIndex}
                width={width}
                height={height}
                drag={strip.drag}
                uriForKey={(key) => lookUri(lookCache[key])}
              />
            ) : (
              <Image
                source={{ uri: resolveMediaUrl(currentUri) || currentUri }}
                style={{ width, height }}
                contentFit="contain"
              />
            )}
            {holding && holdUri ? (
              // Оригинал лежит внутри той же вьюхи, что и текущий кадр, поэтому
              // наследует обе трансформации — раскрытие и щипок — и сравнение
              // показывает ровно тот же участок в том же масштабе.
              <Image
                source={{ uri: holdUri }}
                style={[StyleSheet.absoluteFill, { width, height }]}
                contentFit="contain"
                pointerEvents="none"
              />
            ) : null}
          </Reanimated.View>
        </Animated.View>
        {/* <Text style={[styles.fsHint, { top: topInset + 8 }]} pointerEvents="none">
          {strip.looped
            ? 'Свайп — луки по кругу · щипок — масштаб · нажмите — выход'
            : 'Щипок — масштаб · нажмите — выход'}
        </Text> */}
          </View>
        </GestureDetector>
        </BlurTargetLayer>
        {notice ? (
          <View
            style={[styles.fsNotice, { bottom: Math.max(98, bottomInset + 88) }]}
            pointerEvents="none">
            <Text style={styles.fsNoticeText}>{notice}</Text>
          </View>
        ) : null}
        <View
          style={[styles.fsButtons, { bottom: Math.max(28, bottomInset + 16) }]}
          pointerEvents="box-none">
          <IconBtn
            label={sharing ? 'Отправляем…' : 'Поделиться'}
            icon={sharing ? 'hourglass-outline' : 'share-outline'}
            onPress={shareLook}
          />
          <IconBtn
            label={saving ? 'Сохраняем…' : 'Сохранить в галерею'}
            icon={saving ? 'hourglass-outline' : 'download-outline'}
            onPress={saveToGallery}
          />
          {holdUri ? (
            <IconBtn
              label="Оригинал"
              icon="images-outline"
              onPressIn={() => {
                setHolding(true);
                onHoldOriginal(true);
              }}
              onPressOut={() => {
                setHolding(false);
                onHoldOriginal(false);
              }}
            />
          ) : null}
          <IconBtn
            label="Удалить лук"
            icon="trash-outline"
            danger
            onPress={() => {
              setHolding(false);
              onHoldOriginal(false);
              onDeleteLook();
            }}
          />
        </View>
        <ConfirmSheet options={fsConfirm} onClose={() => setFsConfirm(null)} />
      </GestureHandlerRootView>
      </BlurTargetProvider>
    </Modal>
  );
}

function IconBtn({
  icon,
  label,
  onPress,
  onPressIn,
  onPressOut,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={({ pressed }) => [styles.iconBtn, danger && styles.iconBtnDanger, pressed && { opacity: 0.8 }]}>
      <Ionicons name={icon} size={22} color="#fafafa" />
    </Pressable>
  );
}

const ProductSheetFields = memo(function ProductSheetFields({
  compact,
  addMode,
  active,
  addUrl,
  setAddUrl,
  addManualOpen,
  setAddManualOpen,
  manualLink,
  manualCategory,
  setManualCategory,
  onPickCategory,
  setManualLink,
  manualImageUri,
  manualBusy,
  lookSelected,
  tryonBusy,
  galleryPan,
  galleryW,
  galleryContentW,
  galleryDrag,
  showScroll,
  onPickManual,
  onResolveCard,
  onCancelAdd,
  onAddManual,
  onTryOn,
  onToggleLook,
  onDelete,
  onToggleTitle,
  onSelectImage,
  prices,
  modelPrices,
  model,
  credits,
}: {
  compact: boolean;
  addMode: boolean;
  active?: Product | null;
  addUrl: string;
  setAddUrl: (v: string) => void;
  addManualOpen: boolean;
  setAddManualOpen: (v: boolean | ((prev: boolean) => boolean)) => void;
  manualLink: string;
  manualCategory: string;
  setManualCategory: (value: string) => void;
  /** Смена категории у уже добавленного товара. */
  onPickCategory: (slot: string) => void;
  setManualLink: (v: string) => void;
  manualImageUri: string | null;
  manualBusy: boolean;
  lookSelected: string[];
  tryonBusy: boolean;
  galleryPan: { panHandlers: object };
  galleryW: { current: number };
  galleryContentW: { current: number };
  galleryDrag: Animated.Value;
  showScroll: boolean;
  onPickManual: () => void;
  onResolveCard: () => void;
  onCancelAdd: () => void;
  onAddManual: () => void;
  onTryOn: () => void;
  onToggleLook: () => void;
  onDelete: () => void;
  onToggleTitle: () => void;
  onSelectImage: (url: string) => void;
  prices: Record<string, number> | null;
  modelPrices: ModelPrices[] | null;
  model: string;
  credits: number | null;
}) {
  // «Примерить сразу» пересобирает лук из одной этой вещи (tryOnNow ставит
  // lookSelected: [uid]), поэтому и цена — за лук из одной вещи, а не за текущий
  // набор: иначе подпись врала бы, когда в луке уже несколько вещей или он пуст.
  const tryOnPrice = creditsForLook(prices, modelPrices, model, 1);
  const lookCost =
    tryOnPrice > 0
      ? {
          credits: tryOnPrice,
          left: typeof credits === 'number' ? Math.max(0, credits - tryOnPrice) : null,
        }
      : null;

  // Ссылка на страницу товара: у карточек WB она есть всегда, у ручных — если её ввели.
  const productUrl = (active?.card?.url || '').trim();
  const openableUrl = /^https?:\/\//i.test(productUrl) ? productUrl : null;

  const openProductSite = async () => {
    if (!openableUrl) return;
    try {
      // Внутриприложенческий браузер: пользователь возвращается в примерку одним тапом.
      await openBrowserAsync(openableUrl, {
        presentationStyle: WebBrowserPresentationStyle.AUTOMATIC,
      });
    } catch (e) {
      showToast(e);
    }
  };

  const body = (
    <View style={[styles.detail, compact && styles.detailCompact]}>
      {addMode ? (
        <>
          <Text style={styles.detailTitle}>Новый товар</Text>
          <TextInput
            style={styles.input}
            placeholder="Ссылка Wildberries, Lamoda, Ozon"
            placeholderTextColor={primerkaColors.placeholderOnLight}
            value={addUrl}
            onChangeText={setAddUrl}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            importantForAutofill="no"
            underlineColorAndroid="transparent"
          />
          <View style={styles.btnRow}>
            <Btn fill label="Загрузить карточку" disabled={!addUrl.trim()} onPress={onResolveCard} />
            <Btn fill label="Отмена" secondary onPress={onCancelAdd} />
          </View>
          <View style={styles.addManualToggle}>
            <Btn
              fill
              secondary
              label={addManualOpen ? 'Скрыть ручное добавление' : 'Добавить вручную'}
              onPress={() => setAddManualOpen((v) => !v)}
            />
          </View>
          {addManualOpen ? (
            <View style={styles.manualBlock}>
              <Btn fill secondary label="Загрузить изображение" onPress={onPickManual} />
              {manualImageUri ? (
                <Image source={{ uri: manualImageUri }} style={styles.manualPreview} contentFit="cover" />
              ) : (
                <Text style={styles.meta}>Фото вещи для примерки (обязательно)</Text>
              )}
              <TextInput
                style={styles.input}
                placeholder="Ссылка на товар (необязательно)"
                placeholderTextColor={primerkaColors.placeholderOnLight}
                value={manualLink}
                onChangeText={setManualLink}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                importantForAutofill="no"
                underlineColorAndroid="transparent"
              />
              <Text style={styles.meta}>Категория вещи (на неё опирается примерка)</Text>
              <CategoryChips current={manualCategory} onPick={setManualCategory} />
              <View style={styles.btnRow}>
                <Btn fill label="Добавить товар" disabled={!manualImageUri || manualBusy} onPress={onAddManual} />
              </View>
            </View>
          ) : null}
        </>
      ) : active ? (
        <>
          <Pressable onPress={onToggleTitle}>
            <Text style={styles.detailTitle}>{active.card.title || 'Товар'}</Text>
          </Pressable>
          <Text style={styles.meta}>
            лейбл: {active.card.garment_label || '—'} · тип: {slotLabelRu(garmentSlotForProduct(active))}
          </Text>
          <CategoryChips
            current={garmentSlotForProduct(active)}
            onPick={onPickCategory}
          />
          {openableUrl ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Открыть товар на сайте"
              onPress={() => void openProductSite()}
              style={({ pressed }) => [styles.siteLink, pressed && { opacity: 0.7 }]}>
              <Ionicons name="open-outline" size={14} color={primerkaColors.accent} />
              <Text style={styles.siteLinkText}>Открыть товар на сайте</Text>
            </Pressable>
          ) : null}
          {lookCost && lookCost.left !== null ? (
            <Text style={styles.meta}>После примерки останется {lookCost.left}</Text>
          ) : null}
          <View style={styles.btnRow}>
            <Btn
              fill
              label="Примерить сразу"
              hint={creditsHint(tryOnPrice)}
              disabled={tryonBusy}
              onPress={onTryOn}
            />
            <Btn
              fill
              secondary
              label={lookSelected.includes(active.uid) ? 'Убрать из лука' : 'Добавить в лук'}
              onPress={onToggleLook}
            />
            <Btn fill label="Удалить" danger onPress={onDelete} />
          </View>
        </>
      ) : null}
    </View>
  );

  return (
    <>
      {!addMode && active ? (
        <View
          style={styles.gallery}
          onLayout={(e) => {
            galleryW.current = e.nativeEvent.layout.width;
          }}
          {...galleryPan.panHandlers}>
          <Animated.View
            onLayout={(e) => {
              galleryContentW.current = e.nativeEvent.layout.width;
            }}
            style={{
              flexDirection: 'row',
              alignSelf: 'flex-start',
              transform: [{ translateX: galleryDrag }],
            }}>
            {(active.images || []).map((url, i) => {
              const selected = url === active.selectedUrl;
              // Выбранный кадр показываем из нашей копии: CDN маркетплейса не вечен.
              const viewUrl =
                selected ? productDisplayImage(active) || resolveMediaUrl(url) || url : resolveMediaUrl(url) || url;
              return (
                <Pressable key={url} onPress={() => onSelectImage(url)}>
                  <View
                    style={[
                      styles.thumb,
                      selected && styles.thumbSelected,
                      active.bestIndex === i + 1 && !selected && styles.thumbBest,
                    ]}>
                    <Image source={{ uri: viewUrl }} style={styles.thumbImg} contentFit="cover" />
                  </View>
                </Pressable>
              );
            })}
          </Animated.View>
        </View>
      ) : null}
      {showScroll ? (
        <ScrollView
          style={styles.productSheetScroll}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
          showsVerticalScrollIndicator>
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </>
  );
});

function CategoryChips({ current, onPick }: { current: string; onPick: (slot: string) => void }) {
  return (
    <View style={styles.catRow}>
      {Object.entries(GARMENT_SLOT_LABELS).map(([key, label]) => {
        const on = current === key;
        return (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityLabel={`Категория: ${label}`}
            onPress={() => onPick(key)}
            style={({ pressed }) => [styles.catChip, on && styles.catChipOn, pressed && { opacity: 0.85 }]}>
            <Text style={[styles.catText, on && styles.catTextOn]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Btn({
  label,
  onPress,
  secondary,
  danger,
  disabled,
  fill,
  accent,
  small,
  hint,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  danger?: boolean;
  disabled?: boolean;
  fill?: boolean;
  /** Мелкий текст: длинная подпись в узкой панели иначе не влезает. */
  small?: boolean;
  /** Акцентная заливка: главное действие раздела. */
  accent?: boolean;
  /** Мелкая строка под подписью: сколько кредитов спишется за действие. */
  hint?: string;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        fill && styles.btnFill,
        small && styles.btnSmall,
        accent && styles.btnAccent,
        secondary && styles.btnSecondary,
        danger && styles.btnDanger,
        disabled && styles.btnDisabled,
        pressed && { opacity: 0.85 },
      ]}>
      <Text
        style={[
          styles.btnText,
          small && styles.btnTextSmall,
          accent && styles.btnTextAccent,
          disabled && styles.btnTextDisabled,
          secondary && styles.btnTextSecondary,
          danger && styles.btnDangerText,
        ]}>
        {label}
      </Text>
      {hint ? (
        <Text
          style={[
            styles.btnHint,
            (secondary || accent) && styles.btnHintOnLight,
            danger && styles.btnHintDanger,
            disabled && styles.btnTextDisabled,
          ]}
          numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
}

const font = { fontFamily: primerkaFontFamily };

const styles = StyleSheet.create({
  root: { flex: 1 },
  blurTarget: { flex: 1 },
  stageChromePortal: {
    position: 'absolute',
    zIndex: 12,
    elevation: 12,
  },
  safe: { flex: 1, backgroundColor: 'transparent' },
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  page: {
    flex: 1,
    alignSelf: 'center',
    width: '100%',
    paddingHorizontal: 4,
    paddingBottom: 4,
    gap: 4,
    minHeight: 0,
    position: 'relative',
  },
  productsChrome: {
    flexGrow: 0,
    flexShrink: 0,
    position: 'relative',
    zIndex: 80,
  },
  productsChromeFullBleed: {
    marginHorizontal: -4,
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 40,
    backgroundColor: 'rgba(24, 24, 27, 0.32)',
  },
  productUnified: {
    position: 'relative',
    zIndex: 2,
  },
  productUnifiedOpen: {
    overflow: 'visible',
  },
  productChromeBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    zIndex: 0,
    overflow: 'hidden',
    borderRadius: 0,
  },
  sheetBody: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
  },
  productSheetWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '100%',
    marginTop: -1,
    overflow: 'hidden',
    backgroundColor: 'transparent',
    // Панель товара обязана быть выше полосы луков и блока результата:
    // иначе они рисуются поверх открытой формы добавления.
    zIndex: 300,
    elevation: 300,
  },
  productSheetWrapOpen: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 20,
  },
  productSheetScroll: {
    flexGrow: 1,
    minHeight: 0,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 12,
  },
  card: {
    position: 'relative',
    zIndex: 1,
    backgroundColor: 'transparent',
    borderRadius: 0,
    paddingTop: 6,
    paddingBottom: 6,
    paddingHorizontal: 8,
  },
  cardOpen: {
    zIndex: 2,
    borderRadius: 0,
  },
  strip: {
    flexGrow: 0,
    flexShrink: 0,
    height: primerkaLayout.stripSize + 4,
  },
  stripContent: { alignItems: 'center', paddingVertical: 2 },
  stripItem: { marginRight: 6, position: 'relative' },
  stripActive: {},
  stripInLook: {},
  stripFrame: {
    width: primerkaLayout.stripSize,
    height: primerkaLayout.stripSize,
    borderRadius: primerkaLayout.radius,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  stripFrameActive: {},
  stripFrameInLook: {},
  stripImg: { width: '100%', height: '100%' },
  stripAdd: { fontSize: 32, color: '#52525b', fontWeight: '300', ...font },
  badge: {
    position: 'absolute',
    top: 5,
    right: 5,
    zIndex: 2,
    width: primerkaLayout.badgeSize,
    height: primerkaLayout.badgeSize,
    borderRadius: primerkaLayout.badgeSize / 2,
    borderWidth: 1.5,
    borderColor: primerkaColors.lookGreen,
    backgroundColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeOn: { backgroundColor: primerkaColors.lookGreen, borderColor: '#fff' },
  badgeText: { fontSize: 11, color: 'transparent', ...font },
  badgeTextOn: { color: '#fff', fontWeight: '700' },
  slotWarn: {
    marginTop: 6,
    padding: 8,
    fontSize: 13,
    color: primerkaColors.warn,
    backgroundColor: 'transparent',
    borderRadius: 8,
    ...font,
  },
  detail: { paddingBottom: 4 },
  detailCompact: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 10 },
  catRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, marginBottom: 4 },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    // Поверхность блока товара светлая: светлый текст на ней не читался.
    backgroundColor: 'rgba(17,17,17,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(17,17,17,0.18)',
  },
  catChipOn: { backgroundColor: primerkaColors.accentSoft, borderColor: primerkaColors.accentSoft },
  catText: { fontSize: 12, color: 'rgba(17,17,17,0.82)', ...font },
  catTextOn: { color: '#18181b', fontWeight: '600' },
  detailTitle: { fontSize: 15, fontWeight: '600', marginBottom: 6, color: primerkaColors.text, ...font },
  siteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  siteLinkText: {
    fontFamily: primerkaFontFamily,
    fontSize: 13,
    fontWeight: '600',
    color: primerkaColors.accent,
  },
  meta: { fontSize: 13, color: primerkaColors.chipMeta, lineHeight: 18, ...font },
  input: {
    borderRadius: primerkaLayout.fieldRadius,
    paddingVertical: 11,
    paddingHorizontal: 14,
    marginBottom: 8,
    fontSize: 15,
    fontWeight: '500',
    backgroundColor: 'rgba(255,255,255,0.38)',
    color: primerkaColors.text,
    // Android: подсказка/текст не подчёркиваем и ничего не автозаполняем —
    // тёмная полоса под плейсхолдером шла от спеллчека/автофилла, а не от
    // underlineColorAndroid (в RN 0.88 он и так transparent).
    borderBottomWidth: 0,
    textDecorationLine: 'none',
    ...font,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  btnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'stretch',
    width: '100%',
    marginTop: 6,
  },
  addManualToggle: {
    width: '100%',
    marginTop: 8,
  },
  manualBlock: { marginTop: 10, gap: 8 },
  manualPreview: {
    width: 88,
    height: 88,
    borderRadius: primerkaLayout.radius,
    alignSelf: 'flex-start',
    backgroundColor: 'transparent',
  },
  gallery: { marginVertical: 8, marginHorizontal: 8, overflow: 'hidden' },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 6,
    marginRight: 8,
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbSelected: { opacity: 1 },
  thumbBest: { opacity: 0.92 },
  tryonSection: {
    flex: 1,
    minHeight: 0,
    zIndex: 1,
    backgroundColor: 'transparent',
    borderRadius: primerkaLayout.radius,
    padding: 4,
    overflow: 'hidden',
    flexDirection: 'column',
  },
  stage: {
    flex: 1,
    minHeight: 240,
    backgroundColor: primerkaColors.stageBg,
    borderRadius: 6,
    overflow: 'hidden',
  },
  stageImg: { ...StyleSheet.absoluteFill },
  placeholderWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholder: { color: primerkaColors.placeholder, fontSize: 14, ...font },
  placeholderTitle: { color: '#fafafa', fontSize: 18, fontWeight: '600', textAlign: 'center', ...font },
  placeholderHint: {
    color: primerkaColors.placeholder,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 20,
    ...font,
  },
  stageAdd: {
    position: 'absolute',
    top: 8,
    left: 8,
    maxWidth: '48%',
  },
  // Главное действие в правом верхнем углу кадра результата.
  stageAction: {
    position: 'absolute',
    top: 8,
    right: 8,
    maxWidth: '48%',
  },
  stageMsg: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 64,
  },
  stageOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingBottom: 8,
    paddingTop: STAGE_OVERLAY_PAD_TOP,
    gap: 8,
  },
  stageOverlayHidden: { opacity: 0 },
  stageTextRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  stageIcons: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    width: '100%',
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(24,24,27,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  iconBtnDanger: {
    backgroundColor: 'rgba(185,28,28,0.38)',
    borderColor: 'rgba(254,202,202,0.35)',
  },
  chip: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    fontSize: 13,
    maxWidth: '100%',
    ...font,
  },
  chipErr: { color: primerkaColors.danger },
  chipWarn: { color: primerkaColors.warn },
  chipsScroll: { flexGrow: 0, flexShrink: 0, marginTop: 4, maxHeight: 76 },
  chipsScrollContent: { alignItems: 'center', paddingVertical: 2 },
  cacheChip: {
    padding: 2,
    marginRight: 6,
    borderRadius: primerkaLayout.radiusChip,
    backgroundColor: 'transparent',
  },
  cacheChipHit: { opacity: 1 },
  chipImg: { width: 48, height: 48, borderRadius: 6 },
  btn: {
    backgroundColor: primerkaColors.primary,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: primerkaLayout.btnRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnFill: { flex: 1, minWidth: 0 },
  btnSmall: { paddingHorizontal: 10 },
  btnTextSmall: { fontSize: 12 },
  btnHint: { color: 'rgba(250,250,250,0.7)', fontSize: 11, fontWeight: '500', marginTop: 1, ...font },
  btnHintOnLight: { color: 'rgba(17,17,17,0.6)' },
  btnHintDanger: { color: 'rgba(185,28,28,0.75)' },
  btnAccent: { flex: 1, minWidth: 0, backgroundColor: primerkaColors.accentSoft },
  btnTextAccent: { color: primerkaColors.primary },
  btnSecondary: { backgroundColor: primerkaColors.secondary },
  btnDanger: { backgroundColor: primerkaColors.dangerBg },
  btnDisabled: { backgroundColor: 'rgba(100,100,100)' },
  btnTextDisabled: { color: 'rgba(250,250,250,0.45)' },
  btnText: { color: primerkaColors.primaryFg, fontSize: 14, fontWeight: '600', ...font },
  btnTextSecondary: { color: primerkaColors.secondaryFg },
  btnDangerText: { color: primerkaColors.danger },
  modalRoot: { flex: 1, justifyContent: 'center', padding: 20 },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  modalPanel: {
    backgroundColor: 'transparent',
    borderRadius: 12,
    padding: 16,
    maxHeight: '85%',
    zIndex: 2,
  },
  modalTitle: { fontSize: 16, fontWeight: '600', marginBottom: 12, ...font },
  modalTitleLight: { color: '#fafafa' },
  // Пояснение к тарифам восстановления: тот же светлый текст, что и заголовок шита.
  enhanceText: {
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(250,250,250,0.82)',
    marginBottom: 14,
    ...font,
  },
  personGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  personCell: { position: 'relative', width: 88 },
  personItem: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  personCurrent: { opacity: 1 },
  personThumb: { width: '100%', aspectRatio: 3 / 4 },
  personCap: {
    fontSize: 10,
    color: '#fafafa',
    textAlign: 'center',
    padding: 4,
    ...font,
  },
  // Пометка на восстановленном кадре: видно, что версия уже доведена до качества камеры.
  personBadge: {
    position: 'absolute',
    left: 4,
    bottom: 22,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  personBadgeText: {
    fontSize: 9,
    color: '#fafafa',
    ...font,
  },
  personDel: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personDelText: { color: '#fff', fontSize: 16, lineHeight: 18 },
  fsRoot: { flex: 1, backgroundColor: '#000' },
  fsTrack: { flex: 1 },
  fsSlide: { position: 'absolute', top: 0 },
  fsHint: {
    position: 'absolute',
    right: 10,
    color: 'rgba(255,255,255,0.85)',
    fontSize: 13,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    overflow: 'hidden',
    ...font,
  },
  fsNotice: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  fsNoticeText: {
    color: '#fafafa',
    fontSize: 13,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    overflow: 'hidden',
    ...font,
  },
  fsButtons: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 18,
  },
});
