import fs from 'fs/promises';
import path from 'path';
import http from 'http';

class ShopeeShopTracker {
  constructor(shopId, options = {}) {
    this.shopId = shopId;
    this.baseUrl = 'https://data.addlivetag.com/offers/shop-products.php';
    this.limitPerPage = Math.min(options.limitPerPage || 50, 50);
    this.storageFile = options.storageFile || path.join(process.cwd(), `shop_${shopId}_items.json`);
    
    this.affiliateId = '17318640399';
    this.knownItemIds = new Set();
  }

  createAffiliateLink(landingUrl, subId = 'web-auto-sync') {
    const cleanUrl = landingUrl.split('?')[0];
    const encodedLanding = encodeURIComponent(cleanUrl);
    return `https://s.shopee.vn/an_redir?origin_link=${encodedLanding}&affiliate_id=${this.affiliateId}&sub_id=${encodeURIComponent(subId)}`;
  }

  async saveNewProductsToDatabase(newProducts) {
    console.log(`\n[DATABASE] Đang lưu ${newProducts.length} sản phẩm mới vào Web...`);

    for (const product of newProducts) {
      const affLink = this.createAffiliateLink(product.link);

      const productDataToSave = {
        itemId: product.itemId,
        shopId: this.shopId,
        name: product.name,
        price: product.price,
        commissionRate: product.commissionRate,
        affiliateLink: affLink,
        originalLink: product.link,
        createdAt: new Date()
      };

      console.log(` -> Đã thêm vào Web: ${product.name} | Link: ${affLink}`);
    }
  }

  async loadKnownItems() {
    try {
      const data = await fs.readFile(this.storageFile, 'utf-8');
      this.knownItemIds = new Set(JSON.parse(data));
    } catch (error) {
      this.knownItemIds = new Set();
    }
  }

  async saveKnownItems() {
    try {
      const arrayData = Array.from(this.knownItemIds);
      await fs.writeFile(this.storageFile, JSON.stringify(arrayData, null, 2), 'utf-8');
    } catch (error) {
      console.error(`[Storage Error] Lỗi ghi file:`, error.message);
    }
  }

  async fetchAllShopProducts() {
    let page = 1;
    let hasNextPage = true;
    let allProducts = [];

    while (hasNextPage) {
      const params = new URLSearchParams({
        shopId: this.shopId,
        page: page.toString(),
        limit: this.limitPerPage.toString()
      });

      const response = await fetch(`${this.baseUrl}?${params.toString()}`);
      const data = await response.json();

      if (data.status !== 'success' || !Array.isArray(data.products)) break;

      allProducts = allProducts.concat(data.products);
      hasNextPage = data.hasNextPage;
      page++;

      if (hasNextPage) await new Promise(resolve => setTimeout(resolve, 300));
    }

    return allProducts;
  }

  async scanAndDiff() {
    await this.loadKnownItems();
    const currentProducts = await this.fetchAllShopProducts();

    if (currentProducts.length === 0) return;

    const isFirstRun = this.knownItemIds.size === 0;
    const newProducts = [];

    for (const product of currentProducts) {
      const itemIdStr = String(product.itemId);

      if (!this.knownItemIds.has(itemIdStr)) {
        if (!isFirstRun) {
          newProducts.push(product);
        }
        this.knownItemIds.add(itemIdStr);
      }
    }

    if (!isFirstRun && newProducts.length > 0) {
      await this.saveNewProductsToDatabase(newProducts);
    }

    await this.saveKnownItems();
  }

  startCron(intervalMinutes = 10) {
    this.scanAndDiff();
    setInterval(() => this.scanAndDiff(), intervalMinutes * 60 * 1000);
  }
}

// 1. Khởi chạy Cron Tracker
const tracker = new ShopeeShopTracker(1608621545);
tracker.startCron(10); // Quét 10 phút/lần

// 2. Tạo Web Server giả lập cổng HTTP để Render không bị báo lỗi Deploy
const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Shopee Tracker đang chạy 24/7!');
}).listen(PORT, () => {
  console.log(`[Server] Web service đang lắng nghe tại port ${PORT}`);
});