# ❄ Kış Masaüstü (Winter Desktop)

[![Platform](https://img.shields.io/badge/Platform-Windows%2010%20%2F%2011-0078D6?style=flat-square&logo=windows)](https://github.com/zehratuncer/2027)
[![Release](https://img.shields.io/badge/Download-Latest%20(.exe)-F59E0B?style=flat-square&logo=github)](https://github.com/zehratuncer/2027/releases/latest)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron)](https://www.electronjs.org/)
[![.NET](https://img.shields.io/badge/.NET-10%20Win32%20%2F%20DWM-512BD4?style=flat-square&logo=dotnet)](https://dotnet.microsoft.com/)
[![License](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)](./LICENSE)

Windows masaüstünüze doğrudan entegre olan, bilgisayarınızı normal şekilde kullanmaya devam ederken masaüstünüzü canlı bir kış sahnesine dönüştüren **şeffaf ve etkileşimli masaüstü overlay uygulaması**.

> **Açık uygulamalarınız her zaman ön planda kalır:** Dosya Gezgini, tarayıcı veya hangi uygulamayı açarsanız açın ön planda o uygulama bulunur; kardan adamlar, alt kar örtüsü ve kar yağışı doğal biçimde arkada (masaüstünün hemen üzerinde) çalışır. Tam ekran / büyütülmüş uygulamalarda ise sistem kaynaklarını korumak için otomatik olarak gizlenir.

---

## ⚡ Hızlı İndirme *(Kurulumsuz — Node.js / .NET Gerekmez!)*

[**GitHub Releases**](https://github.com/zehratuncer/2027/releases/latest) sayfasından tek tıkla indirip hemen çalıştırabilirsiniz:

- **`Portable.exe`** — Kurulum gerektirmeyen tek dosya *(indir & çift tıkla)*.
- **`Setup.exe`** — Klasik Windows kurulum sihirbazı *(Masaüstü + Başlat Menüsü kısayolu ve temiz kaldırma desteği)*.

---

## ✨ Öne Çıkan Özellikler

### 🌨️ Gerçekçi Kar Yağışı & Akıllı Yüzey Birikmesi
- **3 Derinlik Katmanlı Kar Fiziği:** Arka plan ince kar, orta katman 6 kollu kristal kar taneleri ve ön plan bokeh taneleri; varsayılan **Tipi** modu (*Hafif / Normal / Tipi* seçenekleriyle).
- **Dosya Gezgini & Açık Pencerelerin Üstünde Kar Birikmesi:** Win32 `DWMWA_EXTENDED_FRAME_BOUNDS` + Z-sırası örtüşme (occlusion) motoru sayesinde açık klasör ve pencerelerin **gerçek görsel üst kenarlarında** doğal kar tepecikleri oluşur.
- **Masaüstü Simge & Klasörlerinin Üzerinde Kar:** Windows Accessibility (`oleacc / IAccessible`) API ile masaüstünüzdeki klasör ve kısayolların tam üstünde kar birikir.
- **Sallama & Dökülme Fiziği:** Açık bir pencereyi veya masaüstü simgesini tutup salladığınızda üzerindeki karlar gerçekçi biçimde dökülür; pencereyi kapattığınızda üzerindeki kar aşağı süzülür.

### ⛄ Etkileşimli Kar Birikintisi & 5 Farklı 3B Kardan Adam
- **Sıfırdan Canlı Büyüyen Alt Kar Örtüsü:** Başlangıçta statik hazır tepe yoktur; yalnızca yağan kar taneleri ve dökülen karlarla ekranın altında canlı olarak yükselir.
- **Kar Avuçlama, Yuvarlama & Fırlatma:** Yerde biriken karı sol tıkla tutup yer boyunca yuvarlayarak dev kartopları büyütebilir veya hızla savurup fırlatabilirsiniz (açık pencerelere ve kardan adamlara çarpınca patlar!).
- **Otomatik Kardan Adam İnşa Etme:** İki büyük kartopunu üst üste koyduğunuzda mavi hizalama halkası belirir ve bıraktığınız anda kıvılcımlarla **otomatik olarak yeni bir 3B kardan adam** oluşur!
- **5 Özel 3B Fiziksel Gölgelendirmeli (PBR) Kardan Adam Modeli:**
  - `🎩 Klasik Silindir Şapkalı`
  - `🧶 Bordo Bereli (El Sallayan)`
  - `🎧 Kulaklıklı Mini Kardan Adam`
  - `🎅 Noel Şapkalı`
  - `🕶️ Havalı Güneş Gözlüklü`
- **Canlı Animasyonlar & Tepkiler:**
  - **Paytak Paytak Yürüme & Selamlaşma:** Kardan adamlar kar üzerinde paytak adımlarla gezinip birbirlerine yaklaşınca selamlaşır.
  - **Tüm Modellerde Ayrı 3B Şapka / Bere Fırlama:** Selam verirken, tek tıkladığınızda, rüzgâr estiğinde veya kartopu isabet ettiğinde şapkaları/bereleri havaya fırlayıp kafalarına geri oturur.
  - **Mini Kartopu Savaşı & `"Ah!"` Tepkileri:** Kardan adamlar ara sıra birbirine parabolik kartopları atıp şakalaşır; kartopu yiyen kardan adam sallanarak `"Ah! 😣"`, `"Of! Burnuma geldi! 🥕"`, `"Brrr! 🥶"` gibi tepkiler verip karşılık atar!
  - **Doğal Göz Kırpma, Fareye Meraklı Eğilme, Kar Dansı & Sağ Tık Menüsü:** Her kardan adama sağ tıklayarak görünümünü, boyutunu, animasyonlarını değiştirebilir veya silebilirsiniz.

### 🖥️ Windows Masaüstü Uyumluluğu
- **Açık Uygulamalar Her Zaman Ön Planda:** Gerçek Windows Z-sırası (`Progman/WorkerW` hemen üzeri) ve `WindowFromPoint` koruması sayesinde Dosya Gezgini, tarayıcı, Başlat menüsü ve tüm pencereler her zaman ön planda kalır; açık pencerelerin içine tıkladığınızda arkadaki kardan adamlar etkilenmez, pencerenin üst kenarında kar birikmeye devam eder.
- **Odak Çalmayan & Çerçevesiz Windows 11 Mimarisi:** Electron 45 + `WS_EX_NOACTIVATE` + `roundedCorners: false` + `setShape` ve 60 Hz Win32 etkileşim akışı ile pencere odağı çalmadan ve Windows 11 üst başlık şeridi oluşturmadan çalışır.
- **Gizli Görev Çubuğu (`Auto-Hide Taskbar`) Desteği:** Farenizi en alta indirdiğinizde gizli görev çubuğunuz ve sistem tepsiniz sorunsuz açılır.
- **Kalıcı Ayarlar & Otomatik Başlatma:** Kardan adam konumlarınız ve tercihleriniz kaydedilir; sistem tepsisinden **Windows Açılışında Otomatik Başlat** etkinleştirilebilir.

---

## 🎮 Etkileşim & Kontrol Rehberi

| Eylem | Nasıl Yapılır? |
| :--- | :--- |
| **Kardan Adam Taşıma** | Sol tıkla tutup ekranın istediğiniz yerine sürükleyin |
| **Şapka / Bere Kaldırıp Selamlatma** | Herhangi bir kardan adama tek kez sol tıklayın |
| **Mutlu Zıplatma** | Kardan adama çift tıklayın |
| **Kardan Adam Menüsü** | Kardan adama **sağ tıklayın** *(Görünüm değiştir, boyut, dans, kartopu savaşı, sil)* |
| **Kartopu Yuvarlama & Fırlatma** | Altta biriken kara sol tıkla basılı tutup yerde yuvarlayın; savurup bırakarak fırlatın |
| **Yeni Kardan Adam Yapma** | İki büyük kartopunu üst üste getirin (mavi halka çıkınca bırakın) |
| **Pencere / Simge Karı Dökme** | Üzerinde kar biriken Dosya Gezgini penceresini veya masaüstü simgesini sallayın |

---

## 🏗️ Teknik Mimari

```text
2027/
├── main.js                       # Electron ana süreci, sistem tepsisi ve ayar kalıcılığı
├── preload.js                    # Context-isolated güvenli IPC köprüsü
├── scripts/launch.js             # Geliştirme başlatıcısı (otomatik WindowTracker derleme destekli)
├── 2027-Baslat.vbs               # Geliştirme ortamı için terminal penceresi açmayan sessiz başlatıcı
├── assets/                       # Uygulama ikonu (icon.ico / icon.png) ve sistem tepsisi ikonu
├── tracker/                      # .NET 10 (C#) native Windows takip yardımcısı (bağımsız publish destekli)
│   ├── WindowTracker.csproj
│   └── Program.cs                # Win32 Z-sırası, DWM kenar tespiti, WindowFromPoint ve IAccessible simge takibi
└── renderer/
    ├── index.html & styles.css   # Şeffaf tam ekran canvas + Debug HUD & bildirimler
    ├── assets/                   # 3B SDF PBR ile üretilmiş yüksek çözünürlüklü kardan adam & şapka katmanları
    └── src/
        ├── app.js                # 60 FPS ana döngü ve 60 Hz Win32 etkileşim/click-through yönetimi
        ├── snowEngine.js         # 3 katmanlı kar fiziği, pencere ve simge üstü kar birikmesi
        └── snowdriftAndMen.js    # Canlı kar birikintisi, kartopu fiziği, kardan adam yapay zekâsı & animasyonları
```

**Kullanılan Teknolojiler:**
- **Electron 45 + electron-builder** — Şeffaf çerçevesiz masaüstü overlay, sistem tepsisi ve bağımsız Windows `Portable.exe` / NSIS `Setup.exe` paketleme
- **HTML5 Canvas 2D (GPU) + CSS3** — 60 FPS parçacık ve kar motoru
- **.NET 10 (C#, Self-Contained) + Win32 / DWM / OLEACC** — Gerçek zamanlı pencere kenarı, Z-sırası, masaüstü simgesi ve gizli görev çubuğu takibi
- **Python (NumPy + Pillow)** — Ayrı 3B şapka katmanlı PBR kardan adam görsellerinin ve uygulama ikonunun üretimi

---

## 🚀 İndirme ve Kurulum

### Seçenek 1: Tek Tıkla Çalıştır *(Node.js veya .NET Kurulumu Gerekmez!)*

[**GitHub Releases**](https://github.com/zehratuncer/2027/releases/latest) sayfasından `Portable.exe` veya `Setup.exe` sürümünü indirip doğrudan çalıştırabilirsiniz.

> **Not:** İlk açılışta Windows SmartScreen imzasız uygulama uyarısı gösterirse **Ek bilgi → Yine de çalıştır** seçeneğini kullanabilirsiniz.

---

### Seçenek 2: Kaynak Koddan Geliştirme / Paketleme

**Gereksinimler:** Windows 10 / 11, **Node.js 18+**, **.NET 10 SDK**

```powershell
# 1. Repoyu klonlayın
git clone https://github.com/zehratuncer/2027.git
cd 2027

# 2. Bağımlılıkları kurun
npm install

# 3. Geliştirme modunda başlatın (WindowTracker ilk çalıştırmada otomatik derlenir)
npm start

# (İsteğe bağlı) Tek tıkla çalışan Portable.exe + Setup.exe oluşturun (dist/ klasörüne)
npm run dist
```

---

## 📄 Lisans

Bu proje [MIT](./LICENSE) lisansı kapsamında geliştirilmiştir.
