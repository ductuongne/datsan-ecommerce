-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'PARTNER', 'ADMIN');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'BANNED');

-- CreateEnum
CREATE TYPE "SecurityActionType" AS ENUM ('LOGIN_SUCCESS', 'LOGIN_FAILED', 'ACCOUNT_LOCKED', 'PASSWORD_CHANGED', 'ABAC_DENIED', 'WALLET_TOPUP', 'WALLET_DEDUCT', 'WALLET_REFUND', 'APPROVE_VENUE', 'SUSPEND_VENUE', 'APPROVE_SHOP', 'SUSPEND_SHOP', 'UPDATE_COMMISSION', 'HIDE_REVIEW');

-- CreateEnum
CREATE TYPE "SeverityLevel" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ChatType" AS ENUM ('VENUE_SUPPORT', 'SHOP_SUPPORT', 'AI_ASSISTANT');

-- CreateEnum
CREATE TYPE "ChatStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "SenderType" AS ENUM ('CUSTOMER', 'PARTNER', 'AI_BOT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "VenueStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SportType" AS ENUM ('FOOTBALL', 'BADMINTON', 'PICKLEBALL', 'TENNIS', 'BASKETBALL', 'VOLLEYBALL');

-- CreateEnum
CREATE TYPE "CourtStatus" AS ENUM ('AVAILABLE', 'MAINTENANCE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "TimeSlotCategory" AS ENUM ('OFF_PEAK', 'STANDARD', 'PEAK_HOUR');

-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('FULL_PAYMENT', 'SPLIT_MATCH');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING_HOLD', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SkillLevel" AS ENUM ('NEWBIE', 'INTERMEDIATE', 'ADVANCED', 'ALL_LEVELS');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('WAITING_OPPONENT', 'MATCHED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TeamSide" AS ENUM ('HOST_TEAM', 'GUEST_TEAM');

-- CreateEnum
CREATE TYPE "TransactionType" AS ENUM ('PAYMENT', 'WALLET_TOPUP', 'WALLET_REFUND');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('VIETQR', 'INTERNAL_WALLET');

-- CreateEnum
CREATE TYPE "ShopStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "ProductBusinessType" AS ENUM ('SALE_ONLY', 'RENTAL_ONLY', 'BOTH');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('ACTIVE', 'OUT_OF_STOCK', 'HIDDEN');

-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('DELIVERY', 'PICKUP_AT_VENUE');

-- CreateEnum
CREATE TYPE "OrderChannel" AS ENUM ('VENUE_PAGE', 'MARKETPLACE');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CONFIRMED', 'PREPARING', 'SHIPPING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrderItemType" AS ENUM ('SALE', 'RENTAL');

-- CreateEnum
CREATE TYPE "VoucherCategory" AS ENUM ('NEW_USER', 'MATCH_INVITE', 'OFF_PEAK', 'REFERRAL_REWARD', 'GENERAL', 'SHOP_ONLY');

-- CreateEnum
CREATE TYPE "VoucherAppliesTo" AS ENUM ('BOOKING', 'ORDER', 'BOTH');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT');

-- CreateEnum
CREATE TYPE "ReferralStatus" AS ENUM ('REGISTERED', 'FIRST_ORDER_PAID', 'REWARDED');

-- CreateEnum
CREATE TYPE "ArticleStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('PAGE_VIEW', 'SEARCH_VENUE', 'VIEW_VENUE', 'VIEW_PRODUCT', 'CLICK_REFERRAL', 'ADD_TO_CART', 'BEGIN_CHECKOUT', 'BOOKING_CREATED', 'PURCHASE');

-- CreateTable
CREATE TABLE "User" (
    "id" SERIAL NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'USER',
    "fullName" VARCHAR(150) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "phoneNumber" VARCHAR(20) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "avatarUrl" VARCHAR(500),
    "walletBalance" BIGINT NOT NULL DEFAULT 0,
    "addresses" JSONB NOT NULL DEFAULT '[]',
    "tokenVersion" INTEGER NOT NULL DEFAULT 1,
    "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityAuditLog" (
    "id" BIGSERIAL NOT NULL,
    "userId" INTEGER,
    "actionType" "SecurityActionType" NOT NULL,
    "ipAddress" VARCHAR(45) NOT NULL,
    "userAgent" VARCHAR(500) NOT NULL,
    "targetEntity" VARCHAR(100) NOT NULL,
    "targetId" INTEGER,
    "details" TEXT NOT NULL,
    "severity" "SeverityLevel" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecurityAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Chat" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "venueId" INTEGER,
    "shopId" INTEGER,
    "chatType" "ChatType" NOT NULL,
    "status" "ChatStatus" NOT NULL DEFAULT 'OPEN',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "Chat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" BIGSERIAL NOT NULL,
    "chatId" INTEGER NOT NULL,
    "senderId" INTEGER,
    "senderType" "SenderType" NOT NULL,
    "content" TEXT NOT NULL,
    "metadata" JSONB,
    "sendDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isRead" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Venue" (
    "id" SERIAL NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(220) NOT NULL,
    "description" TEXT NOT NULL,
    "phoneNumber" VARCHAR(20) NOT NULL,
    "province" VARCHAR(100) NOT NULL,
    "district" VARCHAR(100) NOT NULL,
    "fullAddress" VARCHAR(300) NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "openTime" TIME(0) NOT NULL,
    "closeTime" TIME(0) NOT NULL,
    "amenities" JSONB NOT NULL DEFAULT '[]',
    "imageUrls" JSONB NOT NULL DEFAULT '[]',
    "commissionRate" DECIMAL(5,2) NOT NULL DEFAULT 10.00,
    "averageRating" DECIMAL(3,2) NOT NULL DEFAULT 0,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "seoMetadata" JSONB NOT NULL DEFAULT '{}',
    "status" "VenueStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Venue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Court" (
    "id" SERIAL NOT NULL,
    "venueId" INTEGER NOT NULL,
    "sportType" "SportType" NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "surfaceType" VARCHAR(100) NOT NULL,
    "isIndoor" BOOLEAN NOT NULL DEFAULT false,
    "basePricePerHour" BIGINT NOT NULL,
    "pricingRules" JSONB NOT NULL DEFAULT '{}',
    "status" "CourtStatus" NOT NULL DEFAULT 'AVAILABLE',

    CONSTRAINT "Court_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" SERIAL NOT NULL,
    "bookingCode" VARCHAR(50) NOT NULL,
    "userId" INTEGER NOT NULL,
    "courtId" INTEGER NOT NULL,
    "voucherCode" VARCHAR(50),
    "district" VARCHAR(100) NOT NULL,
    "sportType" "SportType" NOT NULL,
    "bookingDate" DATE NOT NULL,
    "startTime" TIME(0) NOT NULL,
    "endTime" TIME(0) NOT NULL,
    "slotCategory" "TimeSlotCategory" NOT NULL,
    "courtPrice" BIGINT NOT NULL,
    "voucherDiscount" BIGINT NOT NULL DEFAULT 0,
    "platformCommission" BIGINT NOT NULL DEFAULT 0,
    "finalAmount" BIGINT NOT NULL,
    "paymentMode" "PaymentMode" NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING_HOLD',
    "holdExpiresAt" TIMESTAMP(3),
    "ticketInfo" JSONB,
    "sessionId" VARCHAR(120),
    "utmSource" VARCHAR(100),
    "utmMedium" VARCHAR(100),
    "utmCampaign" VARCHAR(150),
    "cancelReason" VARCHAR(500),
    "customerNote" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMatch" (
    "id" SERIAL NOT NULL,
    "bookingId" INTEGER NOT NULL,
    "hostTeamName" VARCHAR(150) NOT NULL,
    "guestUserId" INTEGER,
    "guestTeamName" VARCHAR(150),
    "sportType" "SportType" NOT NULL,
    "skillLevel" "SkillLevel" NOT NULL,
    "splitRatioHost" INTEGER NOT NULL DEFAULT 50,
    "splitRatioGuest" INTEGER NOT NULL DEFAULT 50,
    "inviteCode" VARCHAR(50) NOT NULL,
    "isPublic" BOOLEAN NOT NULL DEFAULT true,
    "matchDeadline" TIMESTAMP(3) NOT NULL,
    "status" "MatchStatus" NOT NULL DEFAULT 'WAITING_OPPONENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SplitPaymentShare" (
    "id" SERIAL NOT NULL,
    "teamMatchId" INTEGER NOT NULL,
    "voucherCode" VARCHAR(50),
    "discountAmount" BIGINT NOT NULL DEFAULT 0,
    "teamSide" "TeamSide" NOT NULL,
    "shareAmount" BIGINT NOT NULL,
    "qrCodeUrl" VARCHAR(500) NOT NULL,
    "transferContent" VARCHAR(100) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SplitPaymentShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "bookingId" INTEGER,
    "orderId" INTEGER,
    "splitShareId" INTEGER,
    "transactionType" "TransactionType" NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "providerTransId" VARCHAR(120) NOT NULL,
    "amount" BIGINT NOT NULL,
    "checksumSignature" VARCHAR(255) NOT NULL,
    "rawWebhookPayload" TEXT NOT NULL,
    "errorCode" VARCHAR(50),
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shop" (
    "id" SERIAL NOT NULL,
    "ownerId" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(220) NOT NULL,
    "commissionRate" DECIMAL(5,2) NOT NULL,
    "allowDelivery" BOOLEAN NOT NULL DEFAULT false,
    "phoneNumber" VARCHAR(20) NOT NULL,
    "province" VARCHAR(100) NOT NULL,
    "district" VARCHAR(100) NOT NULL,
    "fullAddress" VARCHAR(300) NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "openTime" TIME(0) NOT NULL,
    "closeTime" TIME(0) NOT NULL,
    "logoUrl" VARCHAR(500) NOT NULL,
    "seoMetadata" JSONB NOT NULL DEFAULT '{}',
    "status" "ShopStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Shop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" SERIAL NOT NULL,
    "parentId" INTEGER,
    "name" VARCHAR(150) NOT NULL,
    "slug" VARCHAR(180) NOT NULL,
    "iconUrl" VARCHAR(500),
    "isVisible" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" SERIAL NOT NULL,
    "shopId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "brandName" VARCHAR(100) NOT NULL,
    "sportType" "SportType",
    "name" VARCHAR(250) NOT NULL,
    "slug" VARCHAR(270) NOT NULL,
    "specs" VARCHAR(150),
    "businessType" "ProductBusinessType" NOT NULL,
    "salePrice" BIGINT NOT NULL DEFAULT 0,
    "onlineStockQty" INTEGER NOT NULL DEFAULT 0,
    "isSellOnline" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT NOT NULL,
    "thumbnailUrl" VARCHAR(500) NOT NULL,
    "imageUrls" JSONB NOT NULL DEFAULT '[]',
    "averageRating" DECIMAL(3,2) NOT NULL DEFAULT 0,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "seoMetadata" JSONB NOT NULL DEFAULT '{}',
    "status" "ProductStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VenueProduct" (
    "id" SERIAL NOT NULL,
    "venueId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "venueStockQty" INTEGER NOT NULL DEFAULT 0,
    "rentalStockQty" INTEGER NOT NULL DEFAULT 0,
    "venueSalePrice" BIGINT,
    "rentalPricePerSlot" BIGINT,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "VenueProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cart" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER,
    "sessionId" VARCHAR(120),
    "items" JSONB NOT NULL DEFAULT '[]',
    "abandonedReminderSentAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" SERIAL NOT NULL,
    "orderCode" VARCHAR(50) NOT NULL,
    "userId" INTEGER NOT NULL,
    "shopId" INTEGER NOT NULL,
    "venueId" INTEGER,
    "bookingId" INTEGER,
    "channel" "OrderChannel" NOT NULL,
    "voucherCode" VARCHAR(50),
    "fulfillmentType" "FulfillmentType" NOT NULL,
    "shippingDistrict" VARCHAR(100),
    "itemsSubTotal" BIGINT NOT NULL,
    "shippingFee" BIGINT NOT NULL DEFAULT 0,
    "voucherDiscount" BIGINT NOT NULL DEFAULT 0,
    "platformCommission" BIGINT NOT NULL DEFAULT 0,
    "finalTotal" BIGINT NOT NULL,
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "deliveryInfo" JSONB,
    "pickupInfo" JSONB,
    "sessionId" VARCHAR(120),
    "utmSource" VARCHAR(100),
    "utmMedium" VARCHAR(100),
    "utmCampaign" VARCHAR(150),
    "cancelReason" VARCHAR(500),
    "customerNote" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" SERIAL NOT NULL,
    "orderId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "itemType" "OrderItemType" NOT NULL,
    "productName" VARCHAR(250) NOT NULL,
    "unitPrice" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "rentalSlots" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "venueId" INTEGER,
    "productId" INTEGER,
    "bookingId" INTEGER,
    "orderItemId" INTEGER,
    "rating" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "courtName" VARCHAR(150),
    "mediaUrls" JSONB NOT NULL DEFAULT '[]',
    "partnerReply" TEXT,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Voucher" (
    "id" SERIAL NOT NULL,
    "shopId" INTEGER,
    "ownerUserId" INTEGER,
    "code" VARCHAR(50) NOT NULL,
    "voucherCategory" "VoucherCategory" NOT NULL,
    "appliesTo" "VoucherAppliesTo" NOT NULL DEFAULT 'BOTH',
    "discountType" "DiscountType" NOT NULL,
    "discountValue" BIGINT NOT NULL,
    "minOrderValue" BIGINT NOT NULL DEFAULT 0,
    "maxDiscountAmt" BIGINT,
    "applicableStartTime" TIME(0),
    "applicableEndTime" TIME(0),
    "totalUsageLimit" INTEGER NOT NULL,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "userUsageLimit" INTEGER NOT NULL DEFAULT 1,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Voucher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VoucherRedemption" (
    "id" SERIAL NOT NULL,
    "voucherId" INTEGER NOT NULL,
    "userId" INTEGER NOT NULL,
    "bookingId" INTEGER,
    "orderId" INTEGER,
    "splitShareId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "VoucherRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferralLink" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "clickCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReferralRecord" (
    "id" SERIAL NOT NULL,
    "referralLinkId" INTEGER NOT NULL,
    "referredUserId" INTEGER NOT NULL,
    "rewardVoucherId" INTEGER,
    "status" "ReferralStatus" NOT NULL DEFAULT 'REGISTERED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReferralRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeoArticle" (
    "id" SERIAL NOT NULL,
    "authorId" INTEGER NOT NULL,
    "targetDistrict" VARCHAR(100) NOT NULL,
    "sportType" "SportType",
    "title" VARCHAR(250) NOT NULL,
    "slug" VARCHAR(270) NOT NULL,
    "content" TEXT NOT NULL,
    "thumbnailUrl" VARCHAR(500) NOT NULL,
    "seoMetadata" JSONB NOT NULL DEFAULT '{}',
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "status" "ArticleStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "SeoArticle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrafficEventLog" (
    "id" BIGSERIAL NOT NULL,
    "userId" INTEGER,
    "sessionId" VARCHAR(120) NOT NULL,
    "eventType" "EventType" NOT NULL,
    "pageUrl" VARCHAR(500) NOT NULL,
    "targetEntityType" VARCHAR(50),
    "targetEntityId" INTEGER,
    "utmSource" VARCHAR(100),
    "utmMedium" VARCHAR(100),
    "utmCampaign" VARCHAR(150),
    "deviceType" VARCHAR(50),
    "ipAddress" VARCHAR(45) NOT NULL,
    "userLatitude" DECIMAL(10,7),
    "userLongitude" DECIMAL(10,7),
    "searchDistrict" VARCHAR(100),
    "isSuspiciousClick" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrafficEventLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_status_idx" ON "User"("role", "status");

-- CreateIndex
CREATE INDEX "SecurityAuditLog_createdAt_severity_idx" ON "SecurityAuditLog"("createdAt" DESC, "severity");

-- CreateIndex
CREATE INDEX "SecurityAuditLog_userId_actionType_idx" ON "SecurityAuditLog"("userId", "actionType");

-- CreateIndex
CREATE INDEX "Chat_userId_status_idx" ON "Chat"("userId", "status");

-- CreateIndex
CREATE INDEX "Chat_venueId_status_idx" ON "Chat"("venueId", "status");

-- CreateIndex
CREATE INDEX "Chat_shopId_status_idx" ON "Chat"("shopId", "status");

-- CreateIndex
CREATE INDEX "Message_chatId_sendDate_idx" ON "Message"("chatId", "sendDate");

-- CreateIndex
CREATE UNIQUE INDEX "Venue_slug_key" ON "Venue"("slug");

-- CreateIndex
CREATE INDEX "Venue_district_status_idx" ON "Venue"("district", "status");

-- CreateIndex
CREATE INDEX "Venue_ownerId_idx" ON "Venue"("ownerId");

-- CreateIndex
CREATE INDEX "Venue_latitude_longitude_idx" ON "Venue"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "Court_venueId_sportType_status_idx" ON "Court"("venueId", "sportType", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_bookingCode_key" ON "Booking"("bookingCode");

-- CreateIndex
CREATE INDEX "Booking_courtId_bookingDate_status_idx" ON "Booking"("courtId", "bookingDate", "status");

-- CreateIndex
CREATE INDEX "Booking_userId_createdAt_idx" ON "Booking"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Booking_district_createdAt_idx" ON "Booking"("district", "createdAt");

-- CreateIndex
CREATE INDEX "Booking_sportType_bookingDate_idx" ON "Booking"("sportType", "bookingDate");

-- CreateIndex
CREATE INDEX "Booking_status_holdExpiresAt_idx" ON "Booking"("status", "holdExpiresAt");

-- CreateIndex
CREATE INDEX "Booking_utmSource_createdAt_idx" ON "Booking"("utmSource", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMatch_bookingId_key" ON "TeamMatch"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMatch_inviteCode_key" ON "TeamMatch"("inviteCode");

-- CreateIndex
CREATE INDEX "TeamMatch_sportType_skillLevel_status_isPublic_idx" ON "TeamMatch"("sportType", "skillLevel", "status", "isPublic");

-- CreateIndex
CREATE INDEX "TeamMatch_matchDeadline_status_idx" ON "TeamMatch"("matchDeadline", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SplitPaymentShare_transferContent_key" ON "SplitPaymentShare"("transferContent");

-- CreateIndex
CREATE INDEX "SplitPaymentShare_status_expiresAt_idx" ON "SplitPaymentShare"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SplitPaymentShare_teamMatchId_teamSide_key" ON "SplitPaymentShare"("teamMatchId", "teamSide");

-- CreateIndex
CREATE INDEX "PaymentTransaction_userId_createdAt_idx" ON "PaymentTransaction"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PaymentTransaction_status_createdAt_idx" ON "PaymentTransaction"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_provider_providerTransId_key" ON "PaymentTransaction"("provider", "providerTransId");

-- CreateIndex
CREATE UNIQUE INDEX "Shop_ownerId_key" ON "Shop"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "Shop_slug_key" ON "Shop"("slug");

-- CreateIndex
CREATE INDEX "Shop_district_status_idx" ON "Shop"("district", "status");

-- CreateIndex
CREATE INDEX "Shop_latitude_longitude_idx" ON "Shop"("latitude", "longitude");

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE INDEX "Category_parentId_isVisible_idx" ON "Category"("parentId", "isVisible");

-- CreateIndex
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");

-- CreateIndex
CREATE INDEX "Product_shopId_categoryId_status_idx" ON "Product"("shopId", "categoryId", "status");

-- CreateIndex
CREATE INDEX "Product_sportType_status_idx" ON "Product"("sportType", "status");

-- CreateIndex
CREATE INDEX "Product_isSellOnline_status_sportType_idx" ON "Product"("isSellOnline", "status", "sportType");

-- CreateIndex
CREATE INDEX "VenueProduct_venueId_isAvailable_idx" ON "VenueProduct"("venueId", "isAvailable");

-- CreateIndex
CREATE UNIQUE INDEX "VenueProduct_venueId_productId_key" ON "VenueProduct"("venueId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "Cart"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_sessionId_key" ON "Cart"("sessionId");

-- CreateIndex
CREATE INDEX "Cart_updatedAt_abandonedReminderSentAt_idx" ON "Cart"("updatedAt", "abandonedReminderSentAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderCode_key" ON "Order"("orderCode");

-- CreateIndex
CREATE INDEX "Order_shopId_status_createdAt_idx" ON "Order"("shopId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_userId_createdAt_idx" ON "Order"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_venueId_createdAt_idx" ON "Order"("venueId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_bookingId_idx" ON "Order"("bookingId");

-- CreateIndex
CREATE INDEX "Order_channel_createdAt_idx" ON "Order"("channel", "createdAt");

-- CreateIndex
CREATE INDEX "Order_utmSource_createdAt_idx" ON "Order"("utmSource", "createdAt");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "OrderItem_productId_idx" ON "OrderItem"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "Review_bookingId_key" ON "Review"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "Review_orderItemId_key" ON "Review"("orderItemId");

-- CreateIndex
CREATE INDEX "Review_venueId_isHidden_createdAt_idx" ON "Review"("venueId", "isHidden", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Review_productId_isHidden_createdAt_idx" ON "Review"("productId", "isHidden", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Review_userId_idx" ON "Review"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Voucher_code_key" ON "Voucher"("code");

-- CreateIndex
CREATE INDEX "Voucher_isActive_startDate_endDate_idx" ON "Voucher"("isActive", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "Voucher_shopId_isActive_idx" ON "Voucher"("shopId", "isActive");

-- CreateIndex
CREATE INDEX "Voucher_ownerUserId_idx" ON "Voucher"("ownerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherRedemption_bookingId_key" ON "VoucherRedemption"("bookingId");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherRedemption_orderId_key" ON "VoucherRedemption"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "VoucherRedemption_splitShareId_key" ON "VoucherRedemption"("splitShareId");

-- CreateIndex
CREATE INDEX "VoucherRedemption_voucherId_userId_idx" ON "VoucherRedemption"("voucherId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralLink_userId_key" ON "ReferralLink"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralLink_code_key" ON "ReferralLink"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralRecord_referredUserId_key" ON "ReferralRecord"("referredUserId");

-- CreateIndex
CREATE UNIQUE INDEX "ReferralRecord_rewardVoucherId_key" ON "ReferralRecord"("rewardVoucherId");

-- CreateIndex
CREATE INDEX "ReferralRecord_referralLinkId_status_idx" ON "ReferralRecord"("referralLinkId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SeoArticle_slug_key" ON "SeoArticle"("slug");

-- CreateIndex
CREATE INDEX "SeoArticle_status_targetDistrict_sportType_idx" ON "SeoArticle"("status", "targetDistrict", "sportType");

-- CreateIndex
CREATE INDEX "TrafficEventLog_createdAt_utmSource_isSuspiciousClick_idx" ON "TrafficEventLog"("createdAt", "utmSource", "isSuspiciousClick");

-- CreateIndex
CREATE INDEX "TrafficEventLog_ipAddress_createdAt_idx" ON "TrafficEventLog"("ipAddress", "createdAt");

-- CreateIndex
CREATE INDEX "TrafficEventLog_eventType_searchDistrict_idx" ON "TrafficEventLog"("eventType", "searchDistrict");

-- CreateIndex
CREATE INDEX "TrafficEventLog_sessionId_createdAt_idx" ON "TrafficEventLog"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "TrafficEventLog_utmSource_eventType_createdAt_idx" ON "TrafficEventLog"("utmSource", "eventType", "createdAt");

-- AddForeignKey
ALTER TABLE "SecurityAuditLog" ADD CONSTRAINT "SecurityAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chat" ADD CONSTRAINT "Chat_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "Chat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Venue" ADD CONSTRAINT "Venue_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Court" ADD CONSTRAINT "Court_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_courtId_fkey" FOREIGN KEY ("courtId") REFERENCES "Court"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMatch" ADD CONSTRAINT "TeamMatch_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMatch" ADD CONSTRAINT "TeamMatch_guestUserId_fkey" FOREIGN KEY ("guestUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SplitPaymentShare" ADD CONSTRAINT "SplitPaymentShare_teamMatchId_fkey" FOREIGN KEY ("teamMatchId") REFERENCES "TeamMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_splitShareId_fkey" FOREIGN KEY ("splitShareId") REFERENCES "SplitPaymentShare"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shop" ADD CONSTRAINT "Shop_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenueProduct" ADD CONSTRAINT "VenueProduct_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VenueProduct" ADD CONSTRAINT "VenueProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_venueId_fkey" FOREIGN KEY ("venueId") REFERENCES "Venue"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Voucher" ADD CONSTRAINT "Voucher_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRedemption" ADD CONSTRAINT "VoucherRedemption_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRedemption" ADD CONSTRAINT "VoucherRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRedemption" ADD CONSTRAINT "VoucherRedemption_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRedemption" ADD CONSTRAINT "VoucherRedemption_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VoucherRedemption" ADD CONSTRAINT "VoucherRedemption_splitShareId_fkey" FOREIGN KEY ("splitShareId") REFERENCES "SplitPaymentShare"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralLink" ADD CONSTRAINT "ReferralLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralRecord" ADD CONSTRAINT "ReferralRecord_referralLinkId_fkey" FOREIGN KEY ("referralLinkId") REFERENCES "ReferralLink"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralRecord" ADD CONSTRAINT "ReferralRecord_referredUserId_fkey" FOREIGN KEY ("referredUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReferralRecord" ADD CONSTRAINT "ReferralRecord_rewardVoucherId_fkey" FOREIGN KEY ("rewardVoucherId") REFERENCES "Voucher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeoArticle" ADD CONSTRAINT "SeoArticle_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrafficEventLog" ADD CONSTRAINT "TrafficEventLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Ràng buộc bổ sung cho schema.prisma. Cách dùng: xem README.md

-- ============================================================================
-- 1. BOOKING
-- ============================================================================
CREATE OR REPLACE FUNCTION check_booking_overlap() RETURNS trigger AS $$
BEGIN
  IF NEW."status" = 'CANCELLED' THEN
    RETURN NEW;
  END IF;

  PERFORM 1 FROM "Court" WHERE "id" = NEW."courtId" FOR NO KEY UPDATE;

  IF EXISTS (
    SELECT 1 FROM "Booking" b
    WHERE b."courtId" = NEW."courtId"
      AND b."id" <> COALESCE(NEW."id", -1)
      AND b."status" <> 'CANCELLED'
      AND b."bookingDate" = NEW."bookingDate"
      AND b."startTime" < NEW."endTime"
      AND b."endTime" > NEW."startTime"
  ) THEN
    RAISE EXCEPTION 'BOOKING_OVERLAP: court % da co lich trong khung gio nay', NEW."courtId"
      USING ERRCODE = '23P01';
  END IF;

  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER booking_check_overlap
  BEFORE INSERT OR UPDATE OF "courtId", "bookingDate", "startTime", "endTime", "status" ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION check_booking_overlap();

ALTER TABLE "Booking" ADD CONSTRAINT booking_time_chk
  CHECK ("endTime" > "startTime");

ALTER TABLE "Booking" ADD CONSTRAINT booking_amount_chk
  CHECK ("finalAmount" = "courtPrice" - "voucherDiscount" AND "finalAmount" >= 0);

CREATE OR REPLACE FUNCTION sync_booking_denorm() RETURNS trigger AS $$
BEGIN
  SELECT v."district", c."sportType"
    INTO NEW."district", NEW."sportType"
  FROM "Court" c JOIN "Venue" v ON v."id" = c."venueId"
  WHERE c."id" = NEW."courtId";
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER booking_sync_denorm
  BEFORE INSERT OR UPDATE OF "courtId" ON "Booking"
  FOR EACH ROW EXECUTE FUNCTION sync_booking_denorm();

-- ============================================================================
-- 2. VENUE PRODUCT (tồn kho & giá tại sân)
-- ============================================================================
ALTER TABLE "VenueProduct" ADD CONSTRAINT venueproduct_stock_chk
  CHECK ("venueStockQty" >= 0 AND "rentalStockQty" >= 0);

ALTER TABLE "VenueProduct" ADD CONSTRAINT venueproduct_rental_price_chk
  CHECK ("rentalStockQty" = 0 OR "rentalPricePerSlot" IS NOT NULL);

-- ============================================================================
-- 3. SẢN PHẨM & KHO
-- ============================================================================
ALTER TABLE "Product" ADD CONSTRAINT product_rental_online_chk
  CHECK ("businessType" <> 'RENTAL_ONLY' OR "isSellOnline" = false);

ALTER TABLE "Product" ADD CONSTRAINT product_stock_chk
  CHECK ("onlineStockQty" >= 0);

-- ============================================================================
-- 4. ORDER
-- ============================================================================
ALTER TABLE "Order" ADD CONSTRAINT order_total_chk CHECK (
  "finalTotal" = "itemsSubTotal" + "shippingFee" - "voucherDiscount"
  AND "finalTotal" >= 0
);

ALTER TABLE "Order" ADD CONSTRAINT order_pickup_ship_chk
  CHECK ("fulfillmentType" = 'DELIVERY' OR "shippingFee" = 0);

ALTER TABLE "Order" ADD CONSTRAINT order_pickup_venue_chk
  CHECK ("fulfillmentType" <> 'PICKUP_AT_VENUE' OR "venueId" IS NOT NULL);

ALTER TABLE "Order" ADD CONSTRAINT order_delivery_venue_chk
  CHECK ("fulfillmentType" <> 'DELIVERY' OR "venueId" IS NULL);

ALTER TABLE "OrderItem" ADD CONSTRAINT orderitem_qty_chk
  CHECK ("quantity" > 0 AND "rentalSlots" >= 1);

ALTER TABLE "OrderItem" ADD CONSTRAINT orderitem_type_chk
  CHECK ("itemType" = 'RENTAL' OR "rentalSlots" = 1);

-- ============================================================================
-- 5. REVIEW
-- ============================================================================
ALTER TABLE "Review" ADD CONSTRAINT review_target_chk
  CHECK (("venueId" IS NOT NULL)::int + ("productId" IS NOT NULL)::int = 1);

ALTER TABLE "Review" ADD CONSTRAINT review_proof_chk CHECK (
  ("bookingId"   IS NULL OR "venueId"   IS NOT NULL) AND
  ("orderItemId" IS NULL OR "productId" IS NOT NULL)
);

ALTER TABLE "Review" ADD CONSTRAINT review_rating_chk
  CHECK ("rating" BETWEEN 1 AND 5);

-- ============================================================================
-- 6. VOUCHER
-- ============================================================================
ALTER TABLE "Voucher" ADD CONSTRAINT voucher_value_chk CHECK (
  "discountValue" > 0 AND
  ("discountType" <> 'PERCENTAGE' OR "discountValue" <= 100)
);

ALTER TABLE "Voucher" ADD CONSTRAINT voucher_quota_chk
  CHECK ("usedCount" BETWEEN 0 AND "totalUsageLimit");

ALTER TABLE "Voucher" ADD CONSTRAINT voucher_date_chk
  CHECK ("endDate" > "startDate");

ALTER TABLE "VoucherRedemption" ADD CONSTRAINT redemption_target_chk CHECK (
  ("bookingId" IS NOT NULL)::int +
  ("orderId" IS NOT NULL)::int +
  ("splitShareId" IS NOT NULL)::int = 1
);

-- ============================================================================
-- 7. GHÉP ĐỘI & CHAT
-- ============================================================================
ALTER TABLE "TeamMatch" ADD CONSTRAINT teammatch_ratio_chk
  CHECK ("splitRatioHost" + "splitRatioGuest" = 100
         AND "splitRatioHost" BETWEEN 0 AND 100);

ALTER TABLE "Chat" ADD CONSTRAINT chat_target_chk CHECK (
  ("chatType" = 'VENUE_SUPPORT' AND "venueId" IS NOT NULL AND "shopId" IS NULL) OR
  ("chatType" = 'SHOP_SUPPORT'  AND "shopId"  IS NOT NULL AND "venueId" IS NULL) OR
  ("chatType" = 'AI_ASSISTANT'  AND "venueId" IS NULL     AND "shopId" IS NULL)
);
