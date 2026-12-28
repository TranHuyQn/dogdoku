import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme';
import { Dog, GoldenBone } from '../components/Dog';
import {
  AnimatedPressable,
  Backdrop,
  ChunkyButton,
  Entrance,
  IdleBob,
  SparkleIcon,
} from '../components/ui';
import { AD_CONFIG, PRODUCTS, purchaseStub, restorePurchasesStub } from '../monetization';

interface Props {
  premium: boolean;
  removeAds: boolean;
  onPurchased: (kind: 'premium' | 'removeAds') => void;
  onExit: () => void;
}

export default function PaywallScreen(props: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        if (!alive) return;
        setBlink(true);
        setTimeout(() => alive && setBlink(false), 150);
        schedule();
      }, 2800);
    };
    schedule();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  const buy = async (kind: 'premium' | 'premiumMonthly' | 'removeAds') => {
    setBusy(kind);
    const ok = await purchaseStub(
      kind === 'premium'
        ? PRODUCTS.premiumYearly.id
        : kind === 'premiumMonthly'
          ? PRODUCTS.premiumMonthly.id
          : PRODUCTS.removeAds.id,
    );
    setBusy(null);
    if (ok) {
      props.onPurchased(kind === 'removeAds' ? 'removeAds' : 'premium');
      setMessage('Đã kích hoạt (bản demo — chưa nối thanh toán thật).');
    }
  };

  const restore = async () => {
    setBusy('restore');
    await restorePurchasesStub();
    setBusy(null);
    setMessage('Đã kiểm tra khôi phục giao dịch (bản demo).');
  };

  return (
    <View style={styles.root}>
      <Backdrop variant="paywall" />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Entrance style={styles.fullWidth}>
          <View style={styles.header}>
            <AnimatedPressable
              onPress={props.onExit}
              style={styles.iconBtn}
              innerStyle={styles.iconBtnInner}
              accessibilityLabel="Quay lại"
            >
              <Text style={styles.iconBtnText}>‹</Text>
            </AnimatedPressable>
            <View style={styles.titlePill}>
              <Text style={styles.title}>Nâng cấp Dogdoku</Text>
            </View>
          </View>
        </Entrance>

        <Entrance delay={70}>
          <View style={styles.hero}>
            <View style={styles.heroDogs}>
              <IdleBob delay={240} distance={6} rotate={3}>
                <Dog variant={1} size={76} blink={blink} />
              </IdleBob>
              <IdleBob distance={10} rotate={1.8} style={styles.heroDogCenter}>
                <Dog variant={3} size={112} blink={blink} />
              </IdleBob>
              <IdleBob delay={480} distance={6} rotate={3}>
                <Dog variant={7} size={76} blink={blink} />
              </IdleBob>
            </View>
            <View style={styles.boneBadge}>
              <GoldenBone size={28} />
              <Text style={styles.boneBadgeText}>Chơi vui hơn, ít gián đoạn hơn</Text>
              <SparkleIcon size={18} />
            </View>
          </View>
        </Entrance>

        <Entrance delay={120} style={styles.fullWidth}>
          <View style={styles.leadCard}>
            <Text style={styles.lead}>
              Chơi thoải mái, quảng cáo trung thực: quảng cáo xen kẽ tối đa 1 lần mỗi{' '}
              {AD_CONFIG.interstitialEveryLevels} màn, chỉ từ màn {AD_CONFIG.interstitialMinLevel}, cách
              nhau ít nhất {AD_CONFIG.interstitialMinIntervalSec / 60} phút. Quảng cáo thưởng chỉ chạy
              khi bạn chủ động bấm.
            </Text>
          </View>
        </Entrance>

        <Entrance delay={180} style={styles.fullWidth}>
          <View style={[styles.plan, styles.planHighlight]}>
            <View style={styles.badge}>
              <SparkleIcon size={15} color="#FFF3A6" />
              <Text style={styles.planBadge}>ĐƯỢC CHỌN NHIỀU NHẤT</Text>
            </View>
            <Text style={styles.planTitle}>{PRODUCTS.premiumYearly.title}</Text>
            <Text style={styles.planPrice}>{PRODUCTS.premiumYearly.priceLabel}</Text>
            {PRODUCTS.premiumYearly.perks.map((perk) => (
              <Text key={perk} style={styles.perk}>✓ {perk}</Text>
            ))}
            <ChunkyButton
              label={props.premium ? 'Đã kích hoạt' : 'Đăng ký Premium'}
              disabled={props.premium || busy !== null}
              onPress={() => buy('premium')}
              style={styles.buyBtn}
            >
              {busy === 'premium' ? <ActivityIndicator color="#FFF" /> : undefined}
            </ChunkyButton>
            <Text style={styles.fine}>
              Dùng thử miễn phí 7 ngày, sau đó tự gia hạn hằng năm, hủy bất cứ lúc nào trong cài đặt
              store. Giá hiển thị là giá dự kiến tại Việt Nam.
            </Text>
          </View>
        </Entrance>

        <Entrance delay={210} style={styles.fullWidth}>
          <View style={styles.plan}>
            <Text style={styles.planTitle}>{PRODUCTS.premiumMonthly.title}</Text>
            <Text style={styles.planPrice}>{PRODUCTS.premiumMonthly.priceLabel}</Text>
            {PRODUCTS.premiumMonthly.perks.map((perk) => (
              <Text key={perk} style={styles.perk}>✓ {perk}</Text>
            ))}
            <ChunkyButton
              label={props.premium ? 'Đã kích hoạt' : 'Đăng ký theo tháng'}
              disabled={props.premium || busy !== null}
              onPress={() => buy('premiumMonthly')}
              style={styles.buyBtn}
            >
              {busy === 'premiumMonthly' ? <ActivityIndicator color="#FFF" /> : undefined}
            </ChunkyButton>
            <Text style={styles.fine}>
              Tự gia hạn hằng tháng, hủy bất cứ lúc nào trong cài đặt store. Gói năm rẻ hơn khoảng
              58% so với trả theo tháng.
            </Text>
          </View>
        </Entrance>

        <Entrance delay={240} style={styles.fullWidth}>
          <View style={styles.plan}>
            <Text style={styles.planTitle}>{PRODUCTS.removeAds.title}</Text>
            <Text style={[styles.planPrice, styles.planPriceGreen]}>{PRODUCTS.removeAds.priceLabel}</Text>
            {PRODUCTS.removeAds.perks.map((perk) => (
              <Text key={perk} style={styles.perk}>✓ {perk}</Text>
            ))}
            <ChunkyButton
              label={props.removeAds ? 'Đã mua' : 'Mua đứt, xóa quảng cáo'}
              disabled={props.removeAds || busy !== null}
              onPress={() => buy('removeAds')}
              colors={['#A8C3AE', '#7FA98C', '#5F8A6E']}
              edgeColor="#5F8A6E"
              style={styles.buyBtn}
            >
              {busy === 'removeAds' ? <ActivityIndicator color="#FFF" /> : undefined}
            </ChunkyButton>
            <Text style={styles.fine}>Thanh toán một lần, dùng vĩnh viễn trên tài khoản store của bạn.</Text>
          </View>
        </Entrance>

        <AnimatedPressable
          disabled={busy !== null}
          onPress={restore}
          style={styles.restoreBtn}
          innerStyle={styles.restoreInner}
        >
          <Text style={styles.restoreText}>Khôi phục giao dịch đã mua</Text>
        </AnimatedPressable>
        {message && <Text style={styles.message}>{message}</Text>}
        <Text style={styles.demoNote}>
          Bản v1: thanh toán và quảng cáo đang là stub/demo, chưa nối AdMob/RevenueCat thật.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  screen: { flex: 1, backgroundColor: 'transparent' },
  content: {
    padding: 16,
    paddingBottom: 52,
    alignItems: 'center',
    width: '100%',
    maxWidth: 552,
    alignSelf: 'center',
  },
  fullWidth: { width: '100%', maxWidth: 520 },
  header: { flexDirection: 'row', alignItems: 'stretch', gap: 8, width: '100%' },
  iconBtn: {
    backgroundColor: COLORS.card,
    width: 52,
    minHeight: 52,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    shadowColor: '#8E2458',
    shadowOpacity: 0.04,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 4 },
    elevation: 0,
  },
  iconBtnInner: { alignItems: 'center', justifyContent: 'center' },
  iconBtnText: {
    fontSize: 32,
    lineHeight: 34,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: -4,
  },
  titlePill: {
    flex: 1,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  title: { fontSize: 24, fontWeight: '800', color: COLORS.ink },
  hero: { alignItems: 'center', marginTop: 14, position: 'relative', paddingTop: 4 },
  heroDogs: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', minHeight: 112 },
  heroDogCenter: { marginHorizontal: -8, zIndex: 2 },
  boneBadge: {
    backgroundColor: '#FFF7E8',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#EFE0C8',
  },
  boneBadgeText: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  leadCard: {
    backgroundColor: COLORS.card,
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    padding: 15,
    marginTop: 15,
    shadowColor: '#7A4A22',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 0,
  },
  lead: { fontSize: 14.5, fontWeight: '600', color: COLORS.muted, textAlign: 'center', lineHeight: 21 },
  plan: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    borderRadius: 28,
    padding: 21,
    width: '100%',
    marginTop: 16,
    overflow: 'hidden',
    shadowColor: '#5C4326',
    shadowOpacity: 0.04,
    shadowRadius: 11,
    shadowOffset: { width: 0, height: 6 },
    elevation: 0,
  },
  planHighlight: { borderColor: '#E3BFA8', borderBottomColor: '#E3BFA8' },
  badge: {
    backgroundColor: '#F7E8DD',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#EFE0C8',
  },
  planBadge: { fontSize: 11, fontWeight: '800', color: COLORS.accentDark, letterSpacing: 0.8 },
  planTitle: { fontSize: 21, fontWeight: '800', color: COLORS.ink, marginTop: 10 },
  planPrice: { fontSize: 29, fontWeight: '800', color: COLORS.accentDark, marginVertical: 7 },
  planPriceGreen: { color: COLORS.greenDark },
  perk: { fontSize: 15, fontWeight: '600', color: COLORS.ink, lineHeight: 23 },
  buyBtn: { marginTop: 15, width: '100%' },
  fine: { fontSize: 12, color: COLORS.muted, marginTop: 11, lineHeight: 17 },
  restoreBtn: {
    backgroundColor: COLORS.card,
    marginTop: 18,
    minHeight: 50,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomColor: COLORS.border,
    borderBottomWidth: 1,
    shadowColor: '#7A4A22',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 4 },
    elevation: 0,
  },
  restoreInner: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, paddingVertical: 11 },
  restoreText: { fontSize: 15, fontWeight: '800', color: COLORS.accentDark },
  message: { fontSize: 14, color: COLORS.greenDark, fontWeight: '800', marginTop: 9, textAlign: 'center' },
  demoNote: { fontSize: 12.5, fontWeight: '600', color: COLORS.muted, marginTop: 14, textAlign: 'center' },
});
