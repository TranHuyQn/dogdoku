# Dogdoku

Game logic-grid chủ đề chó, Expo React Native + TypeScript, một codebase cho
Android và iOS. Toàn bộ code, hình chó (SVG vẽ gốc), màn chơi (sinh bằng thuật
toán) đều tự viết — clean-room, không dùng code/asset/dữ liệu màn/thương hiệu
của bất kỳ game nào khác. Chỉ học cơ chế chung họ Queens/Star Battle và bài học
sản phẩm ở `phan-tich-meowdoku.md` (giai đoạn 1).

## Cách chơi

- Bàn N×N chia thành N vùng màu liên thông. Đặt N chú chó sao cho mỗi vùng màu,
  mỗi hàng và mỗi cột có đúng 1 chú, và không hai chú nào chạm nhau — kể cả
  chạm chéo.
- Thao tác (đợt 1, 29/12/2026): chạm 1 lần bật/tắt X (miễn phí), chạm đúp
  (cửa sổ ~0,35 giây) hoặc chạm giữ lâu để đặt chó, vuốt để sơn X hàng loạt
  theo trạng thái ô bắt đầu (khóa trục vuốt, chống vuốt chéo nhầm).
  Đặt chó sai: chó biến mất, ô thành X đỏ vĩnh viễn trong màn, mất 1 tim
  (3 tim/màn); hết tim có thể xem quảng cáo thưởng (stub) để nhận thêm
  2 tim chơi tiếp (tối đa 2 lần cứu hộ/màn), dùng lượt Hồi tim, hoặc chơi lại.
- Công cụ (đợt 2, 29/12/2026): **Gợi ý logic** dùng solver theo bậc — sửa X
  gạch nhầm lên ô đáp án trước, rồi thực hiện nước suy luận bậc thấp nhất
  kèm tô sáng vùng/hàng và một dòng lý do tiếng Việt (bậc chuỗi sâu ghi rõ
  "chuỗi suy luận"); **Chỉ chỗ** đặt hộ 1 chó đúng ở vùng gần hoàn thành
  nhất. Hai công cụ dùng chung kho lượt gợi ý. Mở khóa theo mốc: **Nháp**
  màn 11 (X/chó nháp mờ, áp dụng hoặc xóa; nháp không mất tim/không tính
  điểm, chó nháp khi áp dụng tính như đặt thật), **Chuột kiểm tra** màn 21
  (kiểm tra tối đa 3 ô chọn: ô trống thành X xanh chắc chắn, ô đáp án lật
  chó đúng), **Hồi tim** màn 31 (hồi 1 tim + xóa X đỏ gần nhất, chỉ khi đã
  có lỗi trong màn). Trước mốc nút hiện khóa kèm mốc mở. Kho lượt kiếm qua
  streak daily, quảng cáo thưởng (stub) và quà Premium hằng ngày, có trần
  kho (gợi ý 20, chuột/hồi tim 9). Hoàn tác miễn phí, không hoàn tim;
  undo sau gợi ý/chỉ chỗ/công cụ hoàn lại lượt tương ứng. Tự đánh dấu X
  quanh chó đúng là tiện ích mặc định tắt, mở khóa khi tới màn 15.
- Điểm v3 (đợt 2, thang nhân 10 từ 29/12/2026): chó đúng theo bậc suy luận của nước đi (bậc 1: 100,
  bậc 2: 250, bậc 3: 450, bậc 4: 700) + combo chuỗi hành động đúng liên tiếp
  (X đúng +10 và nối combo, chó đúng cộng thưởng combo trần +200; đặt sai/X
  lên ô đáp án/dùng công cụ làm đứt combo) + chữ khen leo thang bay lên
  (Tốt lắm → Giỏi quá → Xuất sắc → Đỉnh cao → Huyền thoại) kèm âm thanh
  khen theo bậc. Xương vàng +500, cộng vào trình diễn/combo. Mỗi chó đúng
  hiện popup +điểm bay lên tại ô, vùng màu giải quyết trọn hiện chữ
  "Sạch vùng!" (đối chiếu video gameplay Meowdoku của FILGA 29/12/2026;
  thang điểm nhân 10 để tổng điểm màn ở hàng nghìn như video).
  Thưởng thời gian mức phụ (trần 500), tim còn +300/tim. Sao theo
  tim còn, nhưng dùng gợi ý/chỉ chỗ/công cụ/cứu hộ trong màn thì tối đa
  2 sao. Nhân đôi điểm khi thắng lưu thật vào kỷ lục màn + điểm cao nhất.
  **Kỷ lục điểm cũ (v1) giữ nguyên** trong storage, không quy đổi — điểm v2
  và v1 không so trực tiếp được với nhau.
- Âm thanh gốc (đợt 2): vòng piano nhẹ 51 giây (giai điệu gốc, âm lượng
  thấp) + hiệu ứng đánh X/xóa X/đặt chó/sai/gợi ý/thắng/nhặt xương/chuột/
  hồi tim/khen combo 5 bậc, toàn bộ tổng hợp bằng
  `scripts/generate-audio.py` (không tải mạng, không asset game khác),
  phát qua expo-audio. Tắt nhạc/tắt hiệu ứng riêng (toggle âm thanh cũ
  được migration sang cả hai), nhạc tạm dừng khi quảng cáo stub hiện.
- Campaign mở khóa tuần tự, cỡ tăng chậm: 4×4 (màn 1–2) → 5×5 (3–5) → 6×6
  (6–9) → trộn 6–7 → 7–8 → 8–9, 9×9 đầu tiên ở màn 29, 10×10 đầu tiên ở
  màn 65. Màn 1–10 là seed tuyển chọn kiểu tutorial. **Từ màn 61 campaign
  vô hạn** theo seed, trộn bàn 8/9/10×10 với độ khó tăng dần; chọn màn hiển
  thị tiếp tục qua màn biên. **11×11 không dùng trên điện thoại**: bàn ~344px
  trên máy rộng 360px thì ô 11×11 chỉ ~31px, quá nhỏ để chạm tin cậy —
  10×10 (~34px/ô) là giới hạn.
- Độ khó gắn nhãn theo chu kỳ rõ ràng (đợt 3): **KHÓ** từ màn 21 mỗi 5 màn
  (21, 26, 31…), **SIÊU KHÓ** từ màn 35 mỗi 10 màn (35, 45, 55…), **bàn
  Xương Vàng đặc biệt** từ màn 33 mỗi 5 màn (33, 38, 43…). Nhãn hiện ở ô
  chọn màn, nút chơi và subtitle. Điểm logic hiệu chuẩn lại: màn thường bị
  trần < 95 (tối đa "Vừa") nên không có màn khó không nhãn; màn KHÓ phải đạt
  95–139 điểm, SIÊU KHÓ từ 140 điểm.
- **Bàn Xương Vàng đặc biệt**: chỉ **1 tim duy nhất** (không hồi tim/cứu hộ
  quảng cáo), 5–6 xương trị giá +1000/xương, thưởng thắng +2500 điểm và quà
  công cụ theo số xương nhặt được (nền +2 gợi ý/+1 chuột/+1 hồi tim, nhặt
  từ nửa số xương thêm gợi ý, nhặt đủ thêm chuột + mảnh tranh). Được **bỏ
  qua bất cứ lúc nào** — không mất chuỗi thắng, không chặn màn tiếp theo;
  thua bàn đặc biệt cũng vậy.
- **Độ khó động minh bạch**: thua 2 lần liên tiếp ở màn biên thì màn kế được
  giảm một bậc (màn thường sinh lại dễ hơn; màn Khó/Siêu khó/Xương Vàng cho
  sẵn 1 chó đúng) kèm dòng lý do hiển thị; quay lại sau ≥ 3 ngày cũng có bàn
  khởi động dễ hơn. Không bot xếp hạng, không percent giả.
- Daily theo tiến trình: người mới 7×7, tiến trình giữa 8×8, kỳ cựu 9×9 và
  10×10 cuối tuần. **Đóng băng streak 1 lần/tháng** tự động dùng khi lỡ đúng
  1 ngày (trạng thái hiển thị ở thẻ daily), lịch sử daily 7 ngày gần nhất
  (thắng/thua, cỡ, điểm), lịch quà chu kỳ 7 ngày rõ ràng (ngày 4: +2 gợi ý
  +1 chuột; ngày 7: +5 gợi ý +1 chuột +1 hồi tim, lặp mỗi 7 ngày).
- Giữ chân dài hạn (đợt 3): **chuỗi thắng** hiện tại + kỷ lục; **bộ sưu tập
  tranh chó** 9 tranh gốc × 4 mảnh (thắng daily/bàn đặc biệt/mảnh sự kiện
  mùa nhận mảnh, mảnh thừa khi đủ bộ đổi gợi ý); **sự kiện mùa** theo tháng
  (xuân hoa, hè mũ nắng, thu lá, đông khăn ấm — phụ kiện vẽ gốc phủ lên chó
  ở màn chính/sưu tập, 1 mảnh sự kiện/tháng).
- Chơi offline hoàn toàn; tiến trình/thống kê/cài đặt lưu bằng AsyncStorage,
  migration an toàn: người chơi cũ giữ nguyên tiến trình và nhận mảnh tranh
  tương ứng daily/bàn đặc biệt đã thắng.

## Twist: Xương vàng

Một số ô trên bàn có **xương vàng** (1 ô ở bàn 4–5, 2 ô ở 6–7, 3 ô ở 8–9,
4 ô ở 10×10; bàn đặc biệt 5–6 ô trị giá +1000/xương).
Đặt một chú chó **đúng vị trí và kề cạnh** (trên/dưới/trái/phải) ô xương vàng
sẽ nhặt được xương: **+500 điểm** và xương mờ đi. Xương luôn nằm cạnh ít nhất
một ô đáp án nên luôn nhặt được khi giải đúng; đặt chó lên chính ô xương là
đặt sai — lần đầu trong màn chỉ cảnh báo nhẹ không mất tim, lần sau mất tim
như thường. Ô xương bị loại trừ vẫn hiện X mờ dưới xương.

Lý do chọn twist này: nhìn thấy ngay trong 30 giây đầu (xương vàng nổi trên
bàn + dòng luật màu cam + bộ đếm xương), tạo mục tiêu phụ dễ hiểu bên cạnh
luật lõi, thưởng cho việc đặt đúng sớm, và **không phá solver** — xương không
thêm ràng buộc logic nào, nghiệm duy nhất của bàn không đổi. Nó cũng cho điểm
số một lớp khác biệt để so tài daily mà không cần cơ chế phức tạp. Đợt 3 giữ
xương thụ động +500 ở bàn thường nhưng trình diễn mạnh hơn (bay về bộ đếm,
mỗi xương nối thêm combo, chữ "+500 Xương vàng" bay lên, âm thanh riêng) và
dồn twist thật vào bàn Xương Vàng đặc biệt 1 tim — không áp luật phạt thứ tự
gây cảm giác phạt oan.

## Generator + solver (nghiệm duy nhất)

`src/game/puzzle.ts`:

1. Đặt ngẫu nhiên một nghiệm hợp lệ (1 chó/hàng/cột, không chạm nhau).
2. "Mọc" N vùng màu liên thông từ các ô nghiệm với kích thước cố ý lệch:
   vài vùng điểm tựa 1–3 ô (ít dần theo tier, vùng đầu luôn 1 ô) cho nước
   mở đầu hiển nhiên, các vùng còn lại chia phần dư không đều.
3. Solver backtracking bitmask tìm nghiệm phụ; nếu có, chuyển một ô chó của
   nghiệm phụ sang vùng kề (giữ liên thông, không đụng nghiệm gốc, tôn
   trọng trần vùng điểm tựa) để phá nó. Lặp đến khi chỉ còn đúng 1 nghiệm.
4. Chấm độ khó bằng solver logic theo bậc kỹ thuật người chơi thật dùng:
   single → vùng-hàng (pointing/claiming) → khóa tập + giao kề → chuỗi mâu
   thuẫn. Chỉ nhận bàn có nước mở đầu single và giải trọn bằng logic không
   đoán ở tier của màn (màn 1–5 bậc 1, 6–14 bậc 2, 15–27 bậc 3, 28+ bậc 4;
   bàn thường 10×10 vô hạn dùng bậc 3 để giữ trần điểm); nhãn Dễ (<50) /
   Vừa (<95) / Khó (95–139) / Siêu khó (≥140) theo điểm logic, và generator
   ép điểm vào đúng băng của chu kỳ nhãn (thường <95, KHÓ 95–139, SIÊU KHÓ
   ≥140, đặc biệt 80–139).

Seed xác định theo màn/ngày nên mọi người chơi thấy cùng một bàn; generator
tự thử seed kế tiếp nếu một seed không hội tụ, nên luôn trả bàn hợp lệ.
Puzzle được cache theo màn+seed và màn kế được sinh trước ở nền.

Kiểm chứng (gồm campaign 1–120 thật, bàn 10×10, relief, daily theo tiến trình):

```bash
npm run verify:generator          # mặc định kiểm 256 bàn
npx tsx scripts/verify-generator.ts 200
```

Script kiểm độc lập: đúng 1 nghiệm, nghiệm lưu trữ hợp lệ, vùng liên thông,
xương nhặt được, có nước mở đầu single, giải được bằng logic không đoán ở
tier tương ứng, điểm nằm đúng băng nhãn của chu kỳ; in thống kê theo
cỡ/tier + % màn campaign có nước mở đầu + thời gian sinh.
Kết quả đợt 3 (29/12/2026, đo trên VM): 256 bàn, 0 lỗi; campaign 1–60 và
vô hạn 61–120 đều nước mở đầu 60/60, giải logic 60/60; sinh trung bình
~19ms/màn (1–60) và ~63ms/màn (61–120), tối đa 500ms (màn 66, 10×10 KHÓ) —
màn kế được sinh trước ở nền nên người chơi không chờ.

## Chạy thử

```bash
npm install
npm start            # Expo dev server, quét QR bằng Expo Go
npm run android      # hoặc npm run ios / npm run web
npm run typecheck    # tsc --noEmit
npm run export:web   # export bản web tĩnh vào dist/
```

Ảnh chụp UI thật (export web + Chrome headless) ở `screenshots/`:
`01-home.png`, `02-gameplay.png`, `03-win.png`, `04-paywall.png`.
Bản web hỗ trợ deep-link QA: `?screen=game&level=33&demo=rich` (bàn đặc
biệt), `?screen=home&demo=rich|freeze`, `?screen=game&level=36&demo=relief`,
`?screen=win`, `?screen=paywall`, `?screen=daily&demo=rich` (chỉ web, dùng
để chụp/kiểm tra; hồ sơ demo không ghi đè tiến trình thật khi chỉ xem).

## Build Android/iOS bằng EAS

Bundle ID / package name mặc định: **`com.litevn.dogdoku`** cho cả Android
(`app.json` → `expo.android.package`) và iOS (`expo.ios.bundleIdentifier`).
Đổi trước lần upload đầu tiên nếu muốn — sau khi đã lên store thì không đổi
được nữa.

```bash
npm install -g eas-cli
eas login
eas build --platform android --profile production   # AAB cho Play
eas build --platform ios --profile production       # IPA cho App Store
eas build --platform android --profile preview      # APK cài thử nội bộ
eas submit --platform android --profile production
eas submit --platform ios --profile production
```

`eas.json` đã có sẵn 3 profile development/preview/production cho cả hai nền.

## Kiếm tiền (stub trong v1)

Chưa nối SDK quảng cáo/thanh toán thật. Toàn bộ điểm đặt + cấu hình nằm ở
`src/monetization.ts`, UI paywall ở `src/screens/PaywallScreen.tsx`:

- **Premium 1 năm** (giá gốc Mỹ 9,99 USD/năm; Việt Nam 99.000đ/năm, dùng thử
  miễn phí 7 ngày): không quảng cáo xen kẽ, **quà công cụ hằng ngày**
  (+1 gợi ý, +1 chuột, +1 hồi tim khi mở app, có trần kho), **nhân đôi
  điểm miễn phí** không xem quảng cáo, huy hiệu Premium. Gói neo chính
  trên paywall. (Đợt 2 bỏ gợi ý/cứu tim vô hạn để không mất áp lực chơi;
  cứu hộ vẫn qua quảng cáo thưởng +2 tim, tối đa 2 lần/màn, Premium cũng vậy.)
- **Premium 1 tháng** (1,99 USD/tháng; Việt Nam 19.000đ/tháng): cùng quyền
  lợi, cho người muốn thử ngắn hạn. Không bán gói tuần (churn và review xấu).
- **Remove Ads mua đứt** (14,99 USD; Việt Nam 149.000đ một lần, bằng 1,5 lần
  giá Premium năm) — thứ đối thủ không có.
- Giá Việt Nam đặt tay ở mức ~38% giá Mỹ theo sức mua, KHÔNG để store tự quy
  đổi tỷ giá; căn cứ và toán tiền ở `nghien-cuu-gia.md`.
- **Quảng cáo thưởng** (người chơi chủ động bấm): cứu +2 tim khi hết tim
  (tối đa 2 lần/màn), nhận +1 lượt công cụ khi hết kho, nhân đôi điểm khi
  thắng (Premium nhân đôi miễn phí).
- **Quảng cáo xen kẽ có trần trung thực**: chỉ từ màn 10, tối đa 1 lần mỗi
  3 màn, cách nhau ít nhất 180 giây; Premium/Remove Ads tắt hẳn. Trần này
  ghi công khai ngay trên paywall và màn hình chính.
- Mua/khôi phục trong v1 là stub: bấm mua chỉ bật cờ entitlement local và hiện
  ghi chú "bản demo". Âm thanh gốc đã có từ đợt 2 (expo-audio, asset tổng
  hợp trong `assets/audio/`); rung dùng expo-haptics thật trên thiết bị.

## Việc còn thiếu trước khi lên store

Huy đã có sẵn tài khoản Google Play developer và Apple Developer. Còn lại:

1. **Đăng ký app trên hai console** (Play Console + App Store Connect) với
   bundle/package `com.litevn.dogdoku` (hoặc đổi trước lần upload đầu), tạo sản
   phẩm: sub Premium năm + tháng và Remove Ads mua đứt trên cả hai store,
   giá gốc USD, override riêng giá Việt Nam theo `nghien-cuu-gia.md`.
2. **Closed test Play**: tài khoản cá nhân cần 12 tester × 14 ngày liên tục
   trước khi được xin quyền production — nên bắt đầu sớm vì đây là đường
   găng dài nhất.
3. **Nối AdMob + RevenueCat thật**: cần app ID/ad unit ID từ AdMob và sản
   phẩm thật trên console; thay các hàm stub trong `src/monetization.ts`
   (giữ nguyên trần quảng cáo), thêm UMP consent (GDPR) + ATT prompt (iOS).
4. **Store listing**: icon/splash đã có bản gốc đơn giản trong `assets/`
   (nên vẽ lại đẹp hơn), ảnh chụp store (dùng `screenshots/` làm nền, chụp
   lại trên thiết bị thật), mô tả, từ khóa, phân loại độ tuổi.
5. **Privacy**: privacy policy URL, khai Data safety (Play) / App Privacy
   (Apple) — hiện app không thu thập dữ liệu, nhưng AdMob/RevenueCat sẽ thay
   đổi khai báo này.
6. Kiểm thử trên thiết bị thật Android + iOS (âm thanh expo-audio, rung,
   AsyncStorage, hiệu năng/chạm bàn 10×10 — ô ~34px trên máy 360px).

## Cấu trúc project

```
App.tsx                     điều hướng màn hình + nối tiến trình
app.json / eas.json         cấu hình Expo + build EAS (com.litevn.dogdoku)
src/game/puzzle.ts          generator + solver nghiệm duy nhất + daily/level
                            + gợi ý logic/chỉ chỗ/bậc nước đi (đợt 2)
                            + băng nhãn Khó/Siêu khó/Xương Vàng, vô hạn 61+,
                            daily theo tiến trình, relief (đợt 3)
src/retention.ts            đóng băng streak, độ khó động, sưu tập tranh,
                            sự kiện mùa, lịch quà 7 ngày (đợt 3, logic thuần)
src/components/Seasonal.tsx phụ kiện mùa vẽ gốc phủ lên chó (đợt 3)
src/game/scoring.ts         điểm theo bậc, combo, khen, sao (điểm v2)
src/audio.ts                nhạc/hiệu ứng gốc qua expo-audio (đợt 2)
assets/audio/               asset âm thanh tổng hợp (scripts/generate-audio.py)
src/components/Dog.tsx      chó SVG gốc (9 giống/màu), xương vàng, tim
src/screens/HomeScreen.tsx  màn chính, chọn màn có nhãn, sưu tập/lịch quà/lịch sử daily
src/screens/GameScreen.tsx  gameplay: tim (1 tim bàn đặc biệt), công cụ, combo, bỏ qua
src/screens/PaywallScreen.tsx  Premium năm/tháng + Remove Ads mua đứt (stub)
src/monetization.ts         cấu hình trần quảng cáo + stub AdMob/RevenueCat
src/storage.ts              AsyncStorage: tiến trình, streak, thống kê, cài đặt
src/theme.ts                màu vùng + bảng màu chó
scripts/verify-generator.ts kiểm chứng generator 256 bàn gồm 61–120 + 10×10
scripts/generate-audio.py   sinh lại toàn bộ asset âm thanh gốc
screenshots/                4 ảnh chụp UI thật từ bản export web
phan-tich-meowdoku.md       báo cáo giai đoạn 1 (bài học sản phẩm)
```
