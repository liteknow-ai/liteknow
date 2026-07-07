"""创建FAQ风格测试PDF（仅ASCII内容，用于管道完整性测试）"""
import os
import fitz

PDF_PATH = os.path.join(os.path.dirname(__file__), "faq_style_test.pdf")


def create_faq_test_pdf():
    """创建一个FAQ风格的测试PDF，模拟产品运维手册的结构（保留结构，使用ASCII内容）"""
    doc = fitz.open()
    page = doc.new_page()

    font_cn = fitz.Font("china-s")

    def add_line(page, y, text, size=10):
        page.insert_text((50, y), text, fontsize=size, fontname="china-s")
        return y + 20

    y = 50
    # Document title
    y = add_line(page, y, "SampleApp ops manual", size=18)
    y += 10

    # Section 1: Access addresses + numbered items
    y = add_line(page, y, "Access addresses", size=14)
    y = add_line(page, y, "1. Primary: https://app.example.com")
    y = add_line(page, y, "2. Backup: https://app-backup.example.com")
    y = add_line(page, y, "3. Internal: http://192.168.1.100:8080")

    # Section 2: Tenant setup
    y += 10
    y = add_line(page, y, "How to create tenant", size=14)
    y = add_line(page, y, "1. Log into admin console")
    y = add_line(page, y, "2. Select Tenant Management menu")
    y = add_line(page, y, "3. Click Add Tenant button")
    y = add_line(page, y, "4. Fill tenant info and submit")

    # Section 3: Drone dock config
    y += 10
    y = add_line(page, y, "Integrate Puzhou drone dock", size=14)
    y = add_line(page, y, "1. Open system settings")
    y = add_line(page, y, "2. Select Drone Dock module")
    y = add_line(page, y, "3. Fill in API endpoint")
    y = add_line(page, y, "4. Save and test connection")

    # Section 4: FAQ
    y += 10
    y = add_line(page, y, "FAQ - common issues", size=14)
    y = add_line(page, y, "1. Cannot log in")
    y = add_line(page, y, "2. Data sync failed")
    y = add_line(page, y, "3. How to view system logs")

    doc.save(PDF_PATH)
    doc.close()
    print(f"Test PDF created: {PDF_PATH}")
    return PDF_PATH


if __name__ == "__main__":
    create_faq_test_pdf()
