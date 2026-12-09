# Схема базы данных — «Настенька»

PostgreSQL 16, Prisma. Соглашения:
- ID — `cuid2` (строка), кроме справочников без внешнего доступа.
- Деньги — `Int`, **копейки**, поля с суффиксом `Kop`. Проверка `CHECK (… >= 0)` в миграции.
- Время — `timestamptz` (UTC). Бизнес-даты — `date` в поясе `Asia/Tomsk`.
- Товары не удаляются физически, если на них ссылаются заказы — только `archivedAt` (ТЗ §12.3).
- Модели ТЗ §16 сохранены; добавлены служебные (помечены ➕) — они нужны для требований безопасности и транзакционности.

## 1. Сотрудники и доступ

| Модель | Поля | Ограничения / индексы |
|---|---|---|
| **User** | id, login, passwordHash (argon2id), name, role `SELLER\|ADMIN`, status `ACTIVE\|DISABLED`, createdAt, lastLoginAt | `login` UNIQUE |
| ➕ **Session** | id, tokenHash, userId, createdAt, expiresAt, ip, userAgent | `tokenHash` UNIQUE; idx `userId`; удаление по `expiresAt` |
| ➕ **StaffTelegramLink** | userId, chatId, linkedAt | `userId` PK; `chatId` UNIQUE |
| ➕ **RateLimitBucket** | key, windowStart, count | PK (`key`, `windowStart`) |
| **AuditLog** | id, actorUserId?, action, entityType, entityId, diff (jsonb), ip, createdAt | idx (`entityType`,`entityId`), idx `createdAt` |

## 2. Цветы и наличие

| Модель | Поля | Ограничения |
|---|---|---|
| **FlowerType** | id, name, sortOrder, isActive, updatedAt | `name` UNIQUE |
| **FlowerVariant** | id, flowerTypeId, color, colorHex?, retailPriceKop, isAvailable, isActive, availabilityUpdatedAt, availabilityUpdatedBy?, updatedAt | UNIQUE (`flowerTypeId`,`color`); `retailPriceKop > 0` |

`isActive` — вариант вообще продаётся; `isAvailable` — есть в текущую смену. Время последнего обновления наличия (ТЗ §6.4) — `availabilityUpdatedAt` + глобально `Settings.availabilityUpdatedAt`.

## 3. Каталог

| Модель | Поля | Ограничения |
|---|---|---|
| **CatalogCategory** | id, slug, name, sortOrder, isActive | `slug` UNIQUE |
| ➕ **ProductCategory** | productId, categoryId | PK (оба) — товар в нескольких категориях (ТЗ §4.2) |
| **Product** | id, slug, type `READY\|STANDARD\|CUSTOM\|ADDON`, name, description, basePriceKop? (для READY/ADDON — цена; для STANDARD — null, считается), laborPriceKop (работа флориста), prepMinutes, purpose[] (поводы для фильтра), isPremium, status `DRAFT\|PUBLISHED\|ARCHIVED`, isExamplePhoto (фото — пример прошлой работы, ТЗ §14.2), isDemo (тестовые данные), createdAt, updatedAt, archivedAt? | `slug` UNIQUE; idx (`type`,`status`) |
| **ProductImage** | id, productId, storageKey, sortOrder, isMain, width, height | Частичный UNIQUE (`productId`) WHERE `isMain` |
| **RecipeIngredient** | id, productId, flowerTypeId, allowedVariantIds[] (через ➕ `RecipeIngredientVariant`), defaultVariantId, quantity, isRequired, pricingRule `VARIANT_PRICE\|FIXED`, fixedPriceKop? | `quantity > 0` |
| ➕ **RecipeIngredientVariant** | ingredientId, variantId | PK (оба) |
| **ProductComponent** | id, productId, name, kind `PACKAGING\|RIBBON\|MATERIAL\|DECOR\|OTHER`, quantity, retailPriceKop | |
| **ReadyInventory** | productId (PK), quantityAvailable, quantityReserved, updatedAt | `CHECK (quantityReserved >= 0 AND quantityReserved <= quantityAvailable)` — последняя линия защиты от двойной продажи |
| ➕ **Reservation** | id, productId, orderId, quantity, status `ACTIVE\|CONVERTED\|RELEASED`, expiresAt, createdAt | idx (`status`,`expiresAt`) |

Для `STANDARD` поле `availabilityBehavior` не хранится в товаре — глобальная настройка `Settings`.

## 4. Корзина

Корзина хранится **на клиенте** (`localStorage`, переживает закрытие страницы — ТЗ §14.3) и на сервере не сохраняется до оформления: так не нужен аккаунт и нет мусорных строк. Сервер при каждом показе корзины и при оформлении пересчитывает её через `POST /api/cart/quote`.
Модели `Cart/CartItem` из ТЗ §16 реализуются как типы `CartInput` / `CartItemInput` (Zod-схема):
`{ productId, quantity, selectedVariants: { ingredientId → variantId }, giftAddons[] }`.
Если позже понадобится серверная корзина (брошенные корзины, синхронизация устройств) — добавляется без изменения заказов.

## 5. Заказы

| Модель | Поля | Ограничения |
|---|---|---|
| **Order** | id, number (последовательность → `Н-000123`), accessTokenHash, kind `READY_ONLY\|NEEDS_APPROVAL\|CUSTOM`, customerName, customerPhone (E.164), recipientName?, recipientPhone?, deliveryMethod `PICKUP\|DELIVERY`, deliveryAddress?, deliveryDate, deliverySlotId?, cardText?, floristComment?, promoCodeId?, itemsTotalKop, discountKop, deliveryPriceKop, totalKop, fulfillmentStatus, paymentStatus, cancelRequestedAt?, cancelReason?, consentPdAt (согласие на ПДн), version, createdAt, updatedAt | `number` UNIQUE; `accessTokenHash` UNIQUE; `totalKop >= 0`; `totalKop = itemsTotalKop − discountKop + deliveryPriceKop` (CHECK); idx `fulfillmentStatus`, `paymentStatus`, `deliveryDate` |
| **OrderItem** | id, orderId, productId? (nullable — товар могут архивировать), productType, quantity, snapshot (jsonb: название, фото, состав с ценами по компонентам, выбранные цвета), unitPriceKop, lineTotalKop, isPriceFinal | `lineTotalKop = unitPriceKop * quantity` |
| ➕ **CustomRequest** | orderId (PK), budgetKop, preferredFlowers, preferredColors, occasion, sizeNotes, addonsWanted, comment, referenceImageKeys[] | Для сценария В |
| **OrderStatusHistory** | id, orderId, field `FULFILLMENT\|PAYMENT`, fromStatus, toStatus, actorType `CUSTOMER\|STAFF\|SYSTEM\|PROVIDER`, actorUserId?, note, createdAt | idx (`orderId`,`createdAt`) |
| **ChangeProposal** | id, orderId, createdById, proposedItems (jsonb, тот же формат снимка), proposedTotalKop, proposedReadyAt?, message, status `PENDING\|ACCEPTED\|DECLINED\|SUPERSEDED`, respondedAt? | Частичный UNIQUE (`orderId`) WHERE `status='PENDING'` — одно активное предложение |
| ➕ **OrderPhoto** | id, orderId, storageKey, uploadedById, createdAt | фото готового букета |

## 6. Оплата

| Модель | Поля | Ограничения |
|---|---|---|
| **Payment** | id, orderId, provider, externalId?, amountKop, status `PENDING\|SUCCEEDED\|FAILED\|EXPIRED\|CANCELED`, idempotencyKey, confirmationUrl, isTest, createdAt, paidAt?, lastCheckedAt | `idempotencyKey` UNIQUE; UNIQUE (`provider`,`externalId`); частичный UNIQUE (`orderId`) WHERE `status IN ('PENDING','SUCCEEDED')` — не больше одного живого платежа на заказ |
| ➕ **PaymentEvent** | id, provider, eventId, paymentId?, payload (jsonb), receivedAt, processedAt?, result | UNIQUE (`provider`,`eventId`) — повторный webhook не обрабатывается (тест 10) |
| **Refund** | id, paymentId, amountKop, reason, status `PENDING\|SUCCEEDED\|FAILED`, externalRefundId?, idempotencyKey, createdById, createdAt | сумма возвратов ≤ суммы платежа (проверка в сервисе в транзакции с `FOR UPDATE` платежа) |

`Order.paymentStatus` — агрегированный статус заказа (`NOT_REQUIRED_YET … PARTIALLY_REFUNDED`, ТЗ §10.2), выводится из `Payment`/`Refund` только сервисом платежей.

## 7. Акции и промокоды

| Модель | Поля | Ограничения |
|---|---|---|
| **Promotion** | id, name, kind `CROSS_SELL`, triggerProductId? / triggerCategoryId?, targetProductId, discountType `AMOUNT\|PERCENT`, discountValue, startsAt, endsAt, maxPerOrder, combinableWithPromo, isActive | ровно один trigger (CHECK) |
| ➕ **PromoCode** | id, code (верхний регистр), discountType `AMOUNT\|PERCENT\|FREE_DELIVERY`, discountValue, minOrderKop, startsAt, endsAt, maxUses, usesCount, perPhoneLimit?, categoryIds[], isActive | `code` UNIQUE |
| ➕ **PromoRedemption** | id, promoCodeId, orderId, customerPhone, createdAt | UNIQUE (`promoCodeId`,`orderId`) |

Списание `usesCount` — условным UPDATE (`WHERE usesCount < maxUses`) в транзакции создания заказа.

## 8. Доставка и настройки

| Модель | Поля | Ограничения |
|---|---|---|
| **DeliverySlot** | id, date, startTime, endTime, method `PICKUP\|DELIVERY\|BOTH`, capacity, bookedCount, isEnabled, priceOverrideKop? и note (праздничные условия) | UNIQUE (`date`,`startTime`,`method`); `CHECK (bookedCount <= capacity)` |
| ➕ **DeliverySlotTemplate** | weekday, startTime, endTime, method, capacity | из шаблона генерируются слоты на 14 дней вперёд |
| ➕ **Settings** (одна строка) | shopName, address, phone, timezone, deliveryBasePriceKop (25000), deliveryZoneText, reservationMinutes (15), unavailableRecipeBehavior `HIDE\|SHOW_DISABLED`, minPrepMinutes, availabilityUpdatedAt, legal* (реквизиты — требуют заполнения) | |

Бронь слота — `UPDATE … SET bookedCount = bookedCount + 1 WHERE id = :id AND isEnabled AND bookedCount < capacity`; при отмене заказа — декремент (тест 11).

## 9. Уведомления

| Модель | Поля |
|---|---|
| **Notification** | id, audience `STAFF\|CUSTOMER`, recipientUserId?, orderId?, type (`ORDER_CREATED`, `ORDER_PAID`, `PROPOSAL_ANSWERED`, `CANCEL_REQUESTED`, `PAYMENT_FAILED`, `ORDER_ISSUE`, …), payload jsonb, readAt?, createdAt |
| ➕ **NotificationDelivery** | id, notificationId, channel `ADMIN_UI\|TELEGRAM\|SMS`, status `PENDING\|SENT\|FAILED`, attempts, lastError, sentAt? |

## 10. Аналитика
Отдельных таблиц нет — запросы по `Order`/`Payment`/`Refund`. Выручка = сумма `Payment.SUCCEEDED` минус `Refund.SUCCEEDED` за период (по `paidAt` в `Asia/Tomsk`). Неоплаченные заявки не считаются, слово «прибыль» не используется (ТЗ §12.6).

## 11. Персональные данные
ПДн хранятся только в `Order` (+ `CustomRequest`, `Refund.reason`). Доступ — сотрудникам и по токену заказа с маскированием. Срок хранения и обезличивание старых заказов — настройка, **требует решения владельца** (по умолчанию: обезличивание телефона/адреса через 3 года после завершения, финансовые поля сохраняются).
