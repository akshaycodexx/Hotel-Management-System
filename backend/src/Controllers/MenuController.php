<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Services\MenuService;

/**
 * Menu endpoints
 */
class MenuController
{
    private MenuService $service;

    public function __construct()
    {
        $this->service = new MenuService();
    }

    /**
     * GET /api/menu/items
     */
    public function items(): void
    {
        [$page, $perPage] = array_values(Request::pagination(100));

        $filters = Request::only([
            'category',
            'search',
            'available_only',
            'vegetarian_only',
            'price_min',
            'price_max',
            'table_id',
            'tenant_id',
            'session_id',
            'slug'
        ]);

        // Convert string booleans
        if (isset($filters['available_only'])) {
            $filters['available_only'] = filter_var(
                $filters['available_only'],
                FILTER_VALIDATE_BOOLEAN
            );
        }
        if (isset($filters['vegetarian_only'])) {
            $filters['vegetarian_only'] = filter_var(
                $filters['vegetarian_only'],
                FILTER_VALIDATE_BOOLEAN
            );
        }

        $result = $this->service->getItems($filters, $page, $perPage);
        Response::success($result);
    }

    /**
     * GET /api/menu/categories
     */
    public function categories(): void
    {
        $filters = Request::only(['table_id', 'tenant_id', 'session_id', 'slug']);
        $categories = $this->service->getCategories($filters);
        Response::success($categories);
    }

    /**
     * GET /api/menu/items/{id}
     */
    public function show(string $id): void
    {
        $item = $this->service->getItem($id);
        if (!$item) {
            Response::notFound('Menu item not found.');
            return;
        }
        Response::success($item);
    }

    /**
     * GET /api/menu/search
     */
    public function search(): void
    {
        $data = Validator::make(Request::query(), [
            'query' => 'required|string|min:1|max:100',
        ])->validated();

        $filters = Request::only(['category', 'include_unavailable', 'table_id', 'tenant_id', 'session_id', 'slug']);
        $items = $this->service->search($data['query'], $filters);
        Response::success($items);
    }

    /**
     * POST /api/menu/items (Manual Add Dish)
     */
    public function create(): void
    {
        try {
            $body = Request::json() ?? Request::body();
            $created = $this->service->createItem($body);
            Response::success($created, 'Menu item created successfully', HTTP_CREATED);
        } catch (\Throwable $e) {
            Response::error($e->getMessage(), (int) ($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * PUT /api/menu/items/{id} (Manual Edit Dish)
     */
    public function update(string $id): void
    {
        try {
            $body = Request::json() ?? Request::body();
            $updated = $this->service->updateItem($id, $body);
            Response::success($updated, 'Menu item updated successfully');
        } catch (\Throwable $e) {
            Response::error($e->getMessage(), (int) ($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * DELETE /api/menu/items/{id} (Manual Delete Dish)
     */
    public function destroy(string $id): void
    {
        try {
            $deleted = $this->service->deleteItem($id);
            if ($deleted) {
                Response::success(null, 'Menu item deleted successfully');
            } else {
                Response::notFound('Menu item not found.');
            }
        } catch (\Throwable $e) {
            Response::error($e->getMessage(), (int) ($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * POST /api/menu/categories (Manual Add Category)
     */
    public function createCategory(): void
    {
        try {
            $body = Request::json() ?? Request::body();
            $created = $this->service->createCategory($body);
            Response::success($created, 'Category created successfully', HTTP_CREATED);
        } catch (\Throwable $e) {
            Response::error($e->getMessage(), (int) ($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * PUT /api/menu/categories/{id} (Manual Update Category)
     */
    public function updateCategory(string $id): void
    {
        try {
            $body = Request::json() ?? Request::body();
            $updated = $this->service->updateCategory($id, $body);
            Response::success($updated, 'Category updated successfully');
        } catch (\Throwable $e) {
            Response::error($e->getMessage(), (int) ($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * DELETE /api/menu/categories/{id} (Manual Delete Category)
     */
    public function destroyCategory(string $id): void
    {
        try {
            $deleted = $this->service->deleteCategory($id);
            if ($deleted) {
                Response::success(null, 'Category deleted successfully');
            } else {
                Response::notFound('Category not found.');
            }
        } catch (\Throwable $e) {
            Response::error($e->getMessage(), (int) ($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * GET /api/menu/sync/status
     */
    public function syncStatus(): void
    {
        $status = $this->service->getSyncStatus();
        Response::success($status);
    }

    /**
     * POST /api/menu/availability
     */
    public function updateAvailability(): void
    {
        $data = Validator::make(Request::body(), [
            'updates' => 'required|array|min:1',
        ])->validated();

        $count = $this->service->updateAvailability($data['updates']);
        Response::success(
            ['updated_count' => $count],
            "{$count} items updated"
        );
    }

    /**
     * POST /api/menu/upload-image (100% Local / Offline Menu Photo Storage)
     */
    public function uploadImage(): void
    {
        try {
            $uploadDir = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'public' . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'menu';
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }

            // 1. Multipart file upload ($_FILES['image'])
            if (isset($_FILES['image']) && $_FILES['image']['error'] === UPLOAD_ERR_OK) {
                $file = $_FILES['image'];
                $tmpPath = $file['tmp_name'];
                $size = (int) $file['size'];

                if ($size > 10 * 1024 * 1024) {
                    Response::error('File size exceeds 10MB limit', HTTP_BAD_REQUEST);
                    return;
                }

                $mime = null;

                // Method A: Built-in getimagesize (no finfo extension required)
                $imgInfo = @getimagesize($tmpPath);
                if (!empty($imgInfo['mime'])) {
                    $mime = $imgInfo['mime'];
                }

                // Method B: Magic bytes check (handles WebP, PNG, JPG, GIF reliably)
                if (!$mime) {
                    $header = @file_get_contents($tmpPath, false, null, 0, 16);
                    if ($header !== false) {
                        if (str_starts_with($header, "\xFF\xD8\xFF")) {
                            $mime = 'image/jpeg';
                        } elseif (str_starts_with($header, "\x89PNG\r\n\x1a\n")) {
                            $mime = 'image/png';
                        } elseif (str_starts_with($header, "GIF87a") || str_starts_with($header, "GIF89a")) {
                            $mime = 'image/gif';
                        } elseif (str_starts_with($header, "RIFF") && substr($header, 8, 4) === "WEBP") {
                            $mime = 'image/webp';
                        }
                    }
                }

                // Method C: finfo if extension is enabled
                if (!$mime && class_exists('\finfo') && defined('FILEINFO_MIME_TYPE')) {
                    $finfo = new \finfo(FILEINFO_MIME_TYPE);
                    $mime = @$finfo->file($tmpPath);
                }

                // Method D: Client file extension fallback
                if (!$mime) {
                    $origExt = strtolower(pathinfo($file['name'] ?? '', PATHINFO_EXTENSION));
                    if (in_array($origExt, ['jpg', 'jpeg'], true))
                        $mime = 'image/jpeg';
                    elseif ($origExt === 'png')
                        $mime = 'image/png';
                    elseif ($origExt === 'webp')
                        $mime = 'image/webp';
                    elseif ($origExt === 'gif')
                        $mime = 'image/gif';
                }

                $allowed = [
                    'image/jpeg' => 'jpg',
                    'image/png' => 'png',
                    'image/webp' => 'webp',
                    'image/gif' => 'gif',
                ];

                if (!$mime || !isset($allowed[$mime])) {
                    Response::error('Invalid image type. Allowed: JPG, PNG, WEBP, GIF', HTTP_BAD_REQUEST);
                    return;
                }

                $ext = $allowed[$mime];
                $filename = 'dish_' . time() . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
                $targetPath = $uploadDir . DIRECTORY_SEPARATOR . $filename;

                if (!move_uploaded_file($tmpPath, $targetPath)) {
                    Response::error('Failed to save uploaded photo locally', HTTP_INTERNAL_ERROR);
                    return;
                }

                $url = '/uploads/menu/' . $filename;
                Response::success(['url' => $url, 'filename' => $filename], 'Photo saved locally');
                return;
            }

            // 2. Base64 encoded payload: { "image": "data:image/webp;base64,..." }
            $body = Request::json() ?? Request::body();
            if (!empty($body['image']) && is_string($body['image']) && str_starts_with($body['image'], 'data:image/')) {
                $dataUrl = $body['image'];
                if (preg_match('/^data:image\/(\w+);base64,(.+)$/', $dataUrl, $matches)) {
                    $ext = strtolower($matches[1]);
                    if ($ext === 'jpeg')
                        $ext = 'jpg';
                    if (!in_array($ext, ['jpg', 'png', 'webp', 'gif'], true)) {
                        $ext = 'jpg';
                    }

                    $binData = base64_decode($matches[2]);
                    if ($binData === false) {
                        Response::error('Corrupt base64 image data', HTTP_BAD_REQUEST);
                        return;
                    }

                    $filename = 'dish_' . time() . '_' . bin2hex(random_bytes(4)) . '.' . $ext;
                    $targetPath = $uploadDir . DIRECTORY_SEPARATOR . $filename;

                    if (file_put_contents($targetPath, $binData) === false) {
                        Response::error('Failed to save photo locally', HTTP_INTERNAL_ERROR);
                        return;
                    }

                    $url = '/uploads/menu/' . $filename;
                    Response::success(['url' => $url, 'filename' => $filename], 'Photo saved locally');
                    return;
                }
            }

            Response::error('No valid image file uploaded', HTTP_BAD_REQUEST);
        } catch (\Throwable $e) {
            Response::error('Image upload failed: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }
}