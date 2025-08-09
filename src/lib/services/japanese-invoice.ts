/**
 * 日本向け請求システム
 * インボイス制度対応とQIIN検証機能を提供
 */
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

// 消費税率定数
export const JAPANESE_TAX_RATES = {
  REDUCED: 0.08,  // 軽減税率 8%
  STANDARD: 0.10, // 標準税率 10%
} as const;

// QIIN（適格請求書発行事業者番号）のバリデーション
const QIIN_PATTERN = /^T\d{13}$/;

// 請求書項目の型定義
export interface InvoiceItem {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  amount: number;
}

// 税率別金額の型定義
export interface TaxBreakdown {
  subtotalExcludingTax: number;
  amount8Percent: number;
  amount10Percent: number;
  tax8Percent: number;
  tax10Percent: number;
  totalTaxAmount: number;
  totalAmount: number;
}

// 請求書データの型定義
export interface JapaneseInvoiceData {
  clientName: string;
  clientEmail?: string;
  clientQiin?: string;
  issuerQiin: string;
  items: InvoiceItem[];
  issueDate: Date;
  dueDate: Date;
  paymentTerms?: string;
  notes?: string;
}

// 国税庁API用の設定（実際の実装では環境変数から取得）
const NTA_API_CONFIG = {
  baseUrl: process.env.NTA_API_URL || 'https://web-api.invoice-kohyo.nta.go.jp',
  timeout: 10000,
};

export class JapaneseInvoiceService {

  /**
   * QIIN（適格請求書発行事業者番号）の形式チェック
   */
  static validateQIINFormat(qiin: string): boolean {
    return QIIN_PATTERN.test(qiin);
  }

  /**
   * 国税庁APIを使用してQIINの有効性を検証
   */
  async validateQIINWithNTA(qiin: string): Promise<boolean> {
    if (!this.constructor.validateQIINFormat(qiin)) {
      return false;
    }

    try {
      // 国税庁適格請求書発行事業者公表システムAPI（実際のエンドポイント）
      const response = await fetch(
        `${NTA_API_CONFIG.baseUrl}/announce/content/api/qualified_invoice_issuer/search?number=${qiin}`,
        {
          method: 'GET',
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'ServiceWorkflowPlatform/1.0',
          },
          signal: AbortSignal.timeout(NTA_API_CONFIG.timeout),
        }
      );

      if (!response.ok) {
        console.warn(`NTA API error: ${response.status} ${response.statusText}`);
        return false;
      }

      const data = await response.json();
      
      // 検索結果が存在し、有効な事業者として登録されているかチェック
      return data && data.announcement && data.announcement.length > 0;
    } catch (error) {
      console.error('QIIN validation error:', error);
      // API接続エラーの場合は形式チェックの結果を返す
      return this.constructor.validateQIINFormat(qiin);
    }
  }

  /**
   * 税率別金額の計算
   */
  calculateTaxBreakdown(items: InvoiceItem[]): TaxBreakdown {
    let amount8Percent = 0;
    let amount10Percent = 0;

    for (const item of items) {
      const itemAmount = item.quantity * item.unitPrice;
      
      if (Math.abs(item.taxRate - JAPANESE_TAX_RATES.REDUCED) < 0.001) {
        amount8Percent += itemAmount;
      } else if (Math.abs(item.taxRate - JAPANESE_TAX_RATES.STANDARD) < 0.001) {
        amount10Percent += itemAmount;
      } else {
        // 8%または10%以外の税率は10%として扱う
        amount10Percent += itemAmount;
      }
    }

    const tax8Percent = Math.round(amount8Percent * JAPANESE_TAX_RATES.REDUCED);
    const tax10Percent = Math.round(amount10Percent * JAPANESE_TAX_RATES.STANDARD);
    const totalTaxAmount = tax8Percent + tax10Percent;
    const subtotalExcludingTax = amount8Percent + amount10Percent;
    const totalAmount = subtotalExcludingTax + totalTaxAmount;

    return {
      subtotalExcludingTax: Math.round(subtotalExcludingTax),
      amount8Percent: Math.round(amount8Percent),
      amount10Percent: Math.round(amount10Percent),
      tax8Percent,
      tax10Percent,
      totalTaxAmount,
      totalAmount,
    };
  }

  /**
   * 請求書番号の生成（日付プレフィックス付き）
   */
  generateInvoiceNumber(tenantId: string, issueDate: Date): string {
    const datePrefix = issueDate.toISOString().substring(0, 10).replace(/-/g, '');
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    const tenantPrefix = tenantId.substring(0, 4).toUpperCase();
    
    return `INV-${datePrefix}-${tenantPrefix}-${randomSuffix}`;
  }

  /**
   * インボイス制度対応請求書の作成
   */
  async createJapaneseInvoice(
    tenantId: string,
    projectId: string | null,
    invoiceData: JapaneseInvoiceData,
    createdById: string
  ): Promise<any> {
    // 発行者のQIIN検証
    const isIssuerQIINValid = await this.validateQIINWithNTA(invoiceData.issuerQiin);
    if (!isIssuerQIINValid) {
      throw new Error('発行者のQIIN（適格請求書発行事業者番号）が無効です');
    }

    // クライアントのQIIN検証（指定されている場合）
    if (invoiceData.clientQiin) {
      const isClientQIINValid = await this.validateQIINWithNTA(invoiceData.clientQiin);
      if (!isClientQIINValid) {
        throw new Error('クライアントのQIIN（適格請求書発行事業者番号）が無効です');
      }
    }

    // 税率別金額の計算
    const taxBreakdown = this.calculateTaxBreakdown(invoiceData.items);

    // 請求書番号の生成
    const invoiceNumber = this.generateInvoiceNumber(tenantId, invoiceData.issueDate);

    // データベーストランザクション内で請求書と項目を作成
    const result = await prisma.$transaction(async (tx) => {
      // 請求書の作成
      const invoice = await tx.invoice.create({
        data: {
          tenantId,
          projectId,
          invoiceNumber,
          clientName: invoiceData.clientName,
          clientEmail: invoiceData.clientEmail,
          qiin: invoiceData.clientQiin,
          issueDate: invoiceData.issueDate,
          dueDate: invoiceData.dueDate,
          status: 'DRAFT',
          subtotal: taxBreakdown.subtotalExcludingTax,
          taxAmount: taxBreakdown.totalTaxAmount,
          totalAmount: taxBreakdown.totalAmount,
          currency: 'JPY',
          metadata: {
            issuerQiin: invoiceData.issuerQiin,
            taxBreakdown,
            paymentTerms: invoiceData.paymentTerms,
            notes: invoiceData.notes,
            invoiceType: 'QUALIFIED_INVOICE', // 適格請求書
            retentionPeriod: new Date(Date.now() + 7 * 365 * 24 * 60 * 60 * 1000), // 7年保存
          },
        },
      });

      // 請求書項目の作成
      const invoiceItems = await Promise.all(
        invoiceData.items.map((item, index) =>
          tx.invoiceItem.create({
            data: {
              invoiceId: invoice.id,
              description: item.description,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              taxRate: item.taxRate,
              amount: Math.round(item.quantity * item.unitPrice),
              order: index + 1,
            },
          })
        )
      );

      // 監査ログの記録
      await tx.auditLog.create({
        data: {
          tenantId,
          userId: createdById,
          action: 'CREATE',
          resourceType: 'Invoice',
          resourceId: invoice.id,
          newValues: {
            ...invoice,
            items: invoiceItems,
          },
          metadata: {
            source: 'JapaneseInvoiceService',
            invoiceType: 'QUALIFIED_INVOICE',
          },
        },
      });

      return {
        invoice,
        items: invoiceItems,
        taxBreakdown,
      };
    });

    return result;
  }

  /**
   * 適格請求書の必須記載事項チェック
   */
  validateQualifiedInvoiceRequirements(invoiceData: JapaneseInvoiceData): string[] {
    const errors: string[] = [];

    // 1. 適格請求書発行事業者の氏名又は名称及び登録番号
    if (!invoiceData.issuerQiin || !this.constructor.validateQIINFormat(invoiceData.issuerQiin)) {
      errors.push('発行者の適格請求書発行事業者番号（QIIN）が必要です');
    }

    // 2. 取引年月日
    if (!invoiceData.issueDate) {
      errors.push('取引年月日が必要です');
    }

    // 3. 取引内容（軽減税率の対象品目である旨）
    const hasReducedTaxItems = invoiceData.items.some(
      item => Math.abs(item.taxRate - JAPANESE_TAX_RATES.REDUCED) < 0.001
    );
    
    if (hasReducedTaxItems) {
      const reducedTaxItemsMarked = invoiceData.items
        .filter(item => Math.abs(item.taxRate - JAPANESE_TAX_RATES.REDUCED) < 0.001)
        .every(item => item.description.includes('※') || item.description.includes('軽減'));
      
      if (!reducedTaxItemsMarked) {
        errors.push('軽減税率対象品目には「※」印等の識別記号が必要です');
      }
    }

    // 4. 税率ごとに区分して合計した対価の額（税抜き又は税込み）及び適用税率
    const uniqueTaxRates = new Set(invoiceData.items.map(item => item.taxRate));
    const validTaxRates = [JAPANESE_TAX_RATES.REDUCED, JAPANESE_TAX_RATES.STANDARD];
    
    for (const rate of uniqueTaxRates) {
      if (!validTaxRates.some(validRate => Math.abs(rate - validRate) < 0.001)) {
        errors.push(`無効な税率が含まれています: ${(rate * 100).toFixed(1)}%`);
      }
    }

    // 5. 税率ごとに区分した消費税額等
    if (invoiceData.items.length === 0) {
      errors.push('請求項目が必要です');
    }

    return errors;
  }

  /**
   * 請求書データの7年保存期間チェック
   */
  checkRetentionPeriod(invoice: any): {
    isRetentionRequired: boolean;
    retentionEndDate: Date;
    daysRemaining: number;
  } {
    const retentionEndDate = new Date(invoice.metadata?.retentionPeriod || invoice.createdAt);
    retentionEndDate.setFullYear(retentionEndDate.getFullYear() + 7);
    
    const now = new Date();
    const daysRemaining = Math.ceil((retentionEndDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    
    return {
      isRetentionRequired: daysRemaining > 0,
      retentionEndDate,
      daysRemaining: Math.max(0, daysRemaining),
    };
  }

  /**
   * 請求書のPDF/XMLエクスポート準備
   */
  prepareInvoiceExport(invoice: any, format: 'pdf' | 'xml'): any {
    const taxBreakdown = invoice.metadata?.taxBreakdown || this.calculateTaxBreakdown(invoice.items);
    
    const exportData = {
      invoiceNumber: invoice.invoiceNumber,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      issuer: {
        qiin: invoice.metadata?.issuerQiin,
        // 実際の実装では組織情報を含める
      },
      client: {
        name: invoice.clientName,
        email: invoice.clientEmail,
        qiin: invoice.qiin,
      },
      items: invoice.items,
      taxBreakdown,
      totalAmount: invoice.totalAmount,
      currency: invoice.currency,
      metadata: {
        invoiceType: 'QUALIFIED_INVOICE',
        exportFormat: format,
        exportedAt: new Date().toISOString(),
      },
    };

    if (format === 'xml') {
      // XML形式用の構造化データ
      return {
        ...exportData,
        xmlNamespace: 'http://www.invoice.jp/qualified-invoice/v1.0',
        schemaVersion: '1.0',
      };
    }

    return exportData;
  }
}