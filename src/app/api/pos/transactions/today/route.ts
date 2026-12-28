import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const transactions = await prisma.transaction.findMany({
      where: {
        createdAt: { gte: startOfDay },
      },
      include: {
        cashier: { select: { name: true, username: true } },
        items: {
          include: {
            product: { select: { name: true, packName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({
      success: true,
      transactions,
    });
  } catch (error) {
    console.error("[POS_TODAY_TRANSACTIONS_ERROR]", error);
    return NextResponse.json(
      { success: false, message: "Gagal mengambil riwayat transaksi hari ini" },
      { status: 500 }
    );
  }
}
