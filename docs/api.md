# Спецификация API (MVP)

JSON, UTF-8. Деньги — целые копейки (`…Kop`). Ошибки: `{ "error": { "code": "SLOT_FULL", "message": "Этот интервал уже занят, выберите другой" } }` — `message` всегда на русском и человеческим языком (ТЗ §14.3).
Мутирующие запросы проверяют `Origin`. Валидация — Zod; лишние поля отбрасываются. Админские маршруты — только с сессией сотрудника; роль указана в столбце «Доступ».

## Публичные

| Метод и путь | Назначение | Лимит |
|---|---|---|
| GET `/api/catalog?category=&minKop=&maxKop=&flower=&purpose=&available=` | Список карточек с итоговой ценой и статусом доступности | — |
| GET `/api/products/:slug` | Карточка: состав, варианты цвета с флагом доступности, разбор цены | — |
| POST `/api/cart/quote` | Пересчёт корзины: `{ items[], promoCode?, deliveryMethod?, slotId? }` → позиции, скидки, доставка, итог, `kind`, предупреждения (нет в наличии, цвет недоступен) | 60/мин/IP |
| GET `/api/delivery/slots?date=&method=` | Доступные интервалы (заполненные — `available:false`) | — |
| POST `/api/orders` | Оформление: корзина + контакты + `consentPd:true` + `Idempotency-Key` заголовок → `{ orderNumber, accessToken, next: "PAY"\|"WAIT_APPROVAL", paymentUrl? }` | 5/10 мин/IP |
| POST `/api/custom-requests` | Индивидуальная заявка (multipart, до 3 фото-референсов) | 3/10 мин/IP |
| GET `/api/order/:token` | Заказ для покупателя (ПДн маскированы) | 30/мин/IP |
| POST `/api/order/:token/verify-phone` | `{ last4 }` → открывает полные данные на 30 мин (cookie) | 5/15 мин/токен |
| POST `/api/order/:token/pay` | Создать/вернуть живой платёж (только `AWAITING_PAYMENT`) → `{ paymentUrl }` | 10/10 мин |
| POST `/api/order/:token/proposal/:id/accept` · `/decline` | Ответ на предложение изменений | — |
| POST `/api/order/:token/cancel` | Отмена неоплаченного / запрос возврата оплаченного `{ reason }` | 3/час |
| POST `/api/payments/webhook/:provider` | Уведомления провайдера (проверка подлинности, идемпотентность) | — |

## Сотрудники

| Метод и путь | Доступ | Назначение |
|---|---|---|
| POST `/api/admin/auth/login` · `/logout` | — | Вход (5 попыток/15 мин) / выход |
| GET `/api/admin/dashboard` | SELLER | Счётчики по статусам, последние уведомления |
| GET `/api/admin/orders?status=&payment=&date=` | SELLER | Список |
| GET `/api/admin/orders/:id` | SELLER | Полный заказ, история статусов |
| POST `/api/admin/orders/:id/confirm` | SELLER | Подтвердить (+ готовый срок) |
| POST `/api/admin/orders/:id/proposals` | SELLER | Предложить изменения `{ items[], totalKop, readyAt, message }` |
| POST `/api/admin/orders/:id/reject` | SELLER | Отклонить `{ reason }` |
| POST `/api/admin/orders/:id/status` | SELLER | Переход `{ to, note, version }` |
| POST `/api/admin/orders/:id/photos` | SELLER | Фото готового букета |
| POST `/api/admin/orders/:id/refunds` | ADMIN | Возврат `{ amountKop, reason }` |
| GET/PATCH `/api/admin/flowers` | SELLER (наличие) / ADMIN (цены, новые виды) | Наличие и цены; PATCH принимает пакет `{ variantId, isAvailable }[]` |
| CRUD `/api/admin/products` | ADMIN | Товары, рецептуры, компоненты, архив |
| POST `/api/admin/ready` | SELLER | Быстро добавить готовый букет (фото, название, цена, состав, кол-во) |
| POST `/api/admin/ready/:productId/sold` | SELLER | «Продан» в магазине (−1) |
| CRUD `/api/admin/categories` · `/promotions` · `/promo-codes` | ADMIN | |
| GET/PUT `/api/admin/delivery/slots` · `/templates` | ADMIN | Интервалы и ограничения |
| GET/PUT `/api/admin/settings` | ADMIN | Настройки магазина |
| GET `/api/admin/analytics?from=&to=` | ADMIN | Показатели ТЗ §12.6 |
| CRUD `/api/admin/staff` | ADMIN | Сотрудники, сброс пароля, отключение |
| GET `/api/admin/notifications` · POST `…/:id/read` | SELLER | Колокольчик |

## Служебные
| POST `/api/cron/expire-reservations` · `/api/cron/generate-slots` · `/api/cron/telegram-deliveries` | заголовок `Authorization: Bearer $CRON_SECRET` |
|---|---|

Админские экраны используют Server Actions поверх тех же сервисов; REST-маршруты нужны для тестов и будущих клиентов.
