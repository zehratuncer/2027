# 2027 Kış Masaüstü (Winter Desktop 2027)

Windows masaüstüne doğrudan entegre olan, tıklamaları engellemeyen (`click-through`) şeffaf yılbaşı atmosferi uygulaması:

- Ekranın en alt kısmında gerçekçi kar birikintileri ve detaylı kardan adamlar
- Çok katmanlı kar yağışı ve Dosya Gezgini dahil tüm açık pencerelerin üst kenarında gerçekçi kar birikmesi
- Ekranın tam ortasında 2027 yılbaşı geri sayım sayacı
- 1 Ocak 2027 `00:00:00` anında gerçekçi kırmızı-altın havai fişekler, patlama sesleri ve ışıklı **2027** gösterisi

## Geliştirme Fazları

1. **Faz 1:** Şeffaf masaüstü overlay ve sistem tepsisi (System Tray) altyapısı
2. **Faz 2:** .NET 10 Win32 Pencere Takip Servisi (`DWMWA_EXTENDED_FRAME_BOUNDS` + Z-sırası)
3. **Faz 3:** Kar yağışı fiziği ve açık pencere üstü kar birikme motoru
4. **Faz 4:** Ekran altı kar birikintisi ve gerçekçi kardan adamlar
5. **Faz 5:** 2027 geri sayım sayacı, gece yarısı havai fişekleri, sesler ve ışıklı **2027** şovu
6. **Faz 6:** Performans optimizasyonu, Windows açılış entegrasyonu ve son testler
