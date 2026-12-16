import { requireUser } from "@/lib/session";
import { PageHeader } from "@/components/ui";
import { Uploader } from "./uploader";

export default async function UploadPage() {
  await requireUser("asset.upload");
  return (
    <>
      <PageHeader
        title="Upload assets"
        subtitle="Files go straight to secure storage. Each upload starts as a draft until its rights are attached and it is approved."
      />
      <Uploader />
    </>
  );
}
