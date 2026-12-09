# Meta Business Bot: Türkçe Kurulum Rehberi

Instagram ve Facebook'taki yorumlara ve mesajlara otomatik cevap veren, kendi sunucunuzda çalışan bir bot. Yönetim panelinden kural ekleyebilir, cevapları test edebilir ve istatistikleri takip edebilirsiniz. Ayrıntılı İngilizce doküman için [README.md](../README.md) dosyasına bakın.

## Hızlı başlangıç

```bash
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
npm start
```

Tarayıcıda **http://localhost:3000** adresini açın ve `.env` dosyasındaki `ADMIN_PASSWORD` ile giriş yapın.

Windows'ta `scripts\windows\start.bat` dosyasına çift tıklayarak botu arka planda başlatabilir, `scripts\windows\stop.bat` ile durdurabilirsiniz. Loglar `data\logs\bot.log` dosyasına yazılır.

## Meta bilgileri olmadan deneme

`META_PAGE_ACCESS_TOKEN` boş bırakılırsa bot **dry-run** modunda çalışır: cevapları üretir ve kaydeder ama göndermez.

- Panelde **Playground** sayfasından mesaj yazıp botun cevabını görebilirsiniz.
- Gerçek bir Meta webhook'unu simüle etmek için:
  ```bash
  npm run webhook:test -- messenger-message
  npm run webhook:test -- instagram-comment --text "Fiyatı ne kadar?"
  ```

## Gerçek hesaba bağlama

Adım adım rehber: [META_SETUP.md](META_SETUP.md). Kısaca:

1. Meta for Developers'ta uygulama oluşturun ve Messenger ile Instagram ürünlerini ekleyin.
2. `.env` dosyasını doldurun: `META_PAGE_ACCESS_TOKEN`, `META_PAGE_ID`, `META_IG_ACCOUNT_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`.
3. Lokal geliştirmede `TUNNEL=ngrok` ayarlayın ve `npm install @ngrok/ngrok` komutunu bir kez çalıştırın.
4. Webhook adresini `https://…/webhook` olarak girin. Abone olunacak alanlar: Page için `messages` ve `feed`, Instagram için `messages` ve `comments`.
5. Önce **Dry-run** açıkken test edin, sonra kapatın.

## Yapay zekâ (opsiyonel)

`.env` içinde örnek bir ayar:

```env
AI_PROVIDER=openai
AI_MODEL=<model adı>
AI_API_KEY=<anahtar>
AI_BASE_URL=https://router.huggingface.co/v1   # OpenAI kullanıyorsanız boş bırakın
```

Ardından panelde **Settings → AI replies** bölümünden yapay zekâyı açın ve "Business information" alanına işletme bilgilerinizi (fiyatlar, kargo, iade, çalışma saatleri) yazın. Yapay zekâ sadece bu bilgileri kullanır ve müşterinin yazdığı dilde cevap verir.

## Sık sorulanlar

- **Aynı kişiye arka arkaya cevap veriyor mu?** Hayır. Kişi başına bekleme süresi ve saatlik limit var, ikisi de Settings'ten ayarlanabilir.
- **Kendi cevabına tekrar cevap verip döngüye girer mi?** Hayır. Botun kendi mesajları ve yorumları otomatik olarak filtrelenir.
- **Eski (v1) verilerim ne oldu?** İlk açılışta otomatik olarak yeni formata taşındı. Orijinal dosyalar `data/legacy/` klasöründe duruyor.
