import {
  getAccessControlService,
  getAuthVerifier,
  getPortfolioService,
  resolveOwnerEmailForRequest,
} from "@/adapters/container";
import { B3_IMPORT_MAX_FILE_BYTES } from "@/domain/b3-import";
import { NextResponse } from "next/server";

export async function POST(request: Request, { params }: { params: Promise<{ uid: string }> }) {
  const user = await getAuthVerifier().verifyRequest(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const ownerEmail = resolveOwnerEmailForRequest(request);
  const access = await getAccessControlService().checkPortfolioAccess(user, ownerEmail);
  if (!access.canAccessPortfolio) {
    return NextResponse.json(
      {
        error:
          access.status === "unverified_email"
            ? "A verified Google email address is required."
            : "Access denied: account is not approved.",
        code: access.status === "unverified_email" ? "EMAIL_UNVERIFIED" : "ACCESS_DENIED",
        accessStatus: access.status,
      },
      { status: 403 },
    );
  }

  const { uid } = await params;
  const targetUid = decodeURIComponent(uid);
  if (user.uid !== targetUid) {
    return NextResponse.json(
      { error: "Forbidden: cannot access another user's portfolio.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      {
        error: "Please upload a .xlsx file in multipart/form-data field 'file'.",
        code: "MISSING_FILE",
      },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
    return NextResponse.json(
      { error: "Please upload a .xlsx file.", code: "MISSING_FILE", field: "file" },
      { status: 400 },
    );
  }

  const fileName = "name" in file && typeof file.name === "string" ? file.name : "";
  if ("size" in file && typeof file.size === "number" && file.size > B3_IMPORT_MAX_FILE_BYTES) {
    return NextResponse.json(
      {
        error: "Uploaded .xlsx file exceeds the 5 MB limit.",
        code: "FILE_TOO_LARGE",
        field: "file",
      },
      { status: 400 },
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const result = await getPortfolioService().previewB3Import(targetUid, {
    name: fileName,
    buffer,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error.message,
        code: result.error.code,
        field: result.error.field,
      },
      { status: 400 },
    );
  }

  return NextResponse.json({ preview: result.value });
}
