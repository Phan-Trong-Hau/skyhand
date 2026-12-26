---
title: Đóng góp và kiểm thử
description: Chuẩn bị dự án, chạy kiểm tra và gửi thay đổi.
group: reference
order: 8
was: develop
---

Chuẩn bị như ở mục [Từ mã nguồn](install.md#source). Các kiểm tra này phải đạt trước khi mở pull request, và CI cũng chạy chúng:

```sh Kiểm tra
{{check}}
```

Kiểm thử không cần khoá API và không bao giờ động tới chuột, bàn phím hay màn hình thật.

```sh Từng phần
uv run pytest -q tests/test_live.py
cd web && npm test
```

## Quy tắc {#rules}

- Viết kiểm thử trước. Sửa lỗi thì bắt đầu bằng một kiểm thử hỏng vì đúng nguyên nhân.
- Kiểm thử không được dùng chuột, phím hay hình chụp thật. Dùng đồ giả trong `tests/fakes.py` và `tests/fake_compositor.py`.
- Chữ mà người dùng thấy phải có tiếng Anh và tiếng Việt.
- Màu lấy từ `docs/design/tokens.css`.
- Commit theo Conventional Commits, như `fix(safety): ask before Alt on its own`.
- Giữ các quy tắc an toàn trong [AGENTS.md](../../../AGENTS.md).

## Thử trên máy thật {#by-hand}

> Khi đó Skyhand thao tác thật trên máy bạn.

1. Chạy `scripts/check_pointer.py` và xem con trỏ có tới các góc và giữa màn hình không. Nếu có hai màn hình, chạy thêm `scripts/try_monitors.py`: kết quả cuối phải là `VERDICT: PASS`.
2. Chạy `scripts/check_grounding.py`, mở `http://127.0.0.1:8766/` toàn màn hình, rồi bảo Skyhand bấm các nút từ 1 đến 10 theo thứ tự. Phải đúng ít nhất 8 nút.
3. Mở một trình soạn thảo trống, nói “Nhấn phím Enter”, rồi “cho phép” kèm mã số. Con trỏ phải xuống dòng.

## Kiểm tra thư viện {#audit}

```sh Kiểm tra thư viện
for dir in web desktop site; do (cd $dir && npm audit --audit-level=high); done
uv export --no-hashes --no-emit-project --all-groups -q > requirements.audit.txt
uvx pip-audit -r requirements.audit.txt; rm requirements.audit.txt
```

## Thêm {#more}

[CONTRIBUTING.md](../../../CONTRIBUTING.md) có các bước phát hành, [SECURITY.md](../../../SECURITY.md) có cách báo lỗi bảo mật, và [CHANGELOG.md](../../../CHANGELOG.md) ghi các thay đổi. Các tệp này viết bằng tiếng Anh.
