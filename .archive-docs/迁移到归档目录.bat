@echo off
chcp 65001 >nul
echo ============================================
echo  LiteKnow docs 归档迁移脚本
echo  将 .archive-docs 内容迁移到最终归档位置
echo ============================================
echo.

set SRC=D:\dingg\projects\liteknow\.archive-docs
set DST=D:\dingg\projects\liteknow.ai\06-归档\docs

if not exist "%DST%" (
    mkdir "%DST%"
)

echo 源目录: %SRC%
echo 目标目录: %DST%
echo.

for /r "%SRC%" %%f in (*.md) do (
    set "rel=%%f"
    setlocal enabledelayedexpansion
    set "rel=!rel:%SRC%\=!"
    for %%d in ("!rel!") do (
        set "subdir=%%~pd"
        set "subdir=!subdir:~0,-1!"
        if not "!subdir!"=="" (
            if not exist "%DST%\!subdir!" mkdir "%DST%\!subdir!"
        )
    )
    echo 迁移: !rel!
    move "%%f" "%DST%\!rel!" >nul 2>&1
    endlocal
)

echo.
echo 迁移完成。
echo 请检查目标目录: %DST%
echo.
echo 确认无误后，可删除暂存区: %SRC%
pause
