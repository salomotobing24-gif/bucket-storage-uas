import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import './App.css'

function App() {
  const [buckets, setBuckets] = useState([])
  const [allFolders, setAllFolders] = useState([])
  const [files, setFiles] = useState([])
  const [active, setActive] = useState(null)
  const [search, setSearch] = useState('')
  const [selectedFolder, setSelectedFolder] = useState('')
  const [openedFolder, setOpenedFolder] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const currentBucket = buckets.find(b => b.id === active)

  useEffect(() => {
    fetchBuckets()
  }, [])

  async function fetchBuckets() {
    const { data: bucketData, error: bucketError } = await supabase
      .from('buckets')
      .select('*')
      .order('id')

    if (bucketError) {
      alert('Gagal mengambil bucket: ' + bucketError.message)
      return
    }

    const { data: folderData, error: folderError } = await supabase
      .from('folders')
      .select('*')

    if (folderError) {
      alert('Gagal mengambil folder: ' + folderError.message)
      return
    }

    const { data: fileData, error: fileError } = await supabase
      .from('files')
      .select('*')
      .order('created_at', { ascending: false })

    if (fileError) {
      alert('Gagal mengambil file: ' + fileError.message)
      return
    }

    setBuckets(bucketData || [])
    setAllFolders(folderData || [])
    setFiles(fileData || [])

    if (bucketData?.length > 0) {
      setActive(old =>
        bucketData.some(b => b.id === old) ? old : bucketData[0].id
      )
    } else {
      setActive(null)
    }
  }

  async function uploadFile(event) {
    const file = event.target.files[0]
    if (!file || !currentBucket) return

    if (!selectedFolder) {
      alert('Pilih folder tujuan terlebih dahulu.')
      event.target.value = ''
      return
    }

    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'image/jpeg'
    ]

    if (!allowedTypes.includes(file.type)) {
      alert('Format file harus PDF, DOCX, XLSX, atau JPG.')
      event.target.value = ''
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      alert('Ukuran file maksimal 10 MB.')
      event.target.value = ''
      return
    }

    setUploading(true)

    const folder = allFolders.find(
      f => f.bucket_id === currentBucket.id && f.name === selectedFolder
    )

    if (!folder) {
      alert('Folder tidak ditemukan.')
      setUploading(false)
      event.target.value = ''
      return
    }

    const filePath = `${selectedFolder}/${Date.now()}-${file.name}`

    const { error: uploadError } = await supabase.storage
      .from(currentBucket.name)
      .upload(filePath, file)

    if (uploadError) {
      alert('Upload gagal: ' + uploadError.message)
      setUploading(false)
      event.target.value = ''
      return
    }

    const { error: insertError } = await supabase
      .from('files')
      .insert({
        folder_id: folder.id,
        name: file.name,
        storage_path: filePath,
        file_type: file.type,
        file_size: file.size
      })

    if (insertError) {
      await supabase.storage.from(currentBucket.name).remove([filePath])
      alert('Gagal menyimpan data file: ' + insertError.message)
    } else {
      alert('File berhasil diunggah!')
      await fetchBuckets()
    }

    setUploading(false)
    event.target.value = ''
  }

  async function openFile(file) {
    const newTab = window.open('', '_blank')

    const { data, error } = await supabase.storage
      .from(currentBucket.name)
      .createSignedUrl(file.storage_path, 60)

    if (error) {
      if (newTab) newTab.close()
      alert('File gagal dibuka: ' + error.message)
      return
    }

    if (newTab) {
      newTab.location.href = data.signedUrl
    } else {
      window.location.href = data.signedUrl
    }
  }

  async function deleteFile(file) {
    if (!window.confirm(`Yakin ingin menghapus "${file.name}"?`)) return

    setDeleting(true)

    const { error: storageError } = await supabase.storage
      .from(currentBucket.name)
      .remove([file.storage_path])

    if (storageError) {
      alert('Gagal menghapus file Storage: ' + storageError.message)
      setDeleting(false)
      return
    }

    const { error: dbError } = await supabase
      .from('files')
      .delete()
      .eq('id', file.id)

    if (dbError) {
      alert('Gagal menghapus data file: ' + dbError.message)
    } else {
      alert('File berhasil dihapus.')
      await fetchBuckets()
    }

    setDeleting(false)
  }

  async function deleteBucket(bucket) {
    const confirmed = window.confirm(
      `PERINGATAN!\n\nHapus ${bucket.name} beserta seluruh file dan folder di dalamnya?`
    )

    if (!confirmed) return

    setDeleting(true)

    const folderIds = allFolders
      .filter(f => f.bucket_id === bucket.id)
      .map(f => f.id)

    const bucketFiles = files.filter(f =>
      folderIds.includes(f.folder_id)
    )

    if (bucketFiles.length > 0) {
      const { error: storageError } = await supabase.storage
        .from(bucket.name)
        .remove(bucketFiles.map(f => f.storage_path))

      if (storageError) {
        alert('Gagal menghapus file Storage: ' + storageError.message)
        setDeleting(false)
        return
      }
    }

    const { error: dbError } = await supabase
      .from('buckets')
      .delete()
      .eq('id', bucket.id)

    if (dbError) {
      alert('Gagal menghapus bucket: ' + dbError.message)
      setDeleting(false)
      return
    }

    alert('Bucket dan data di dalamnya berhasil dihapus. Wadah Storage kosong masih tersimpan di Supabase.')

    setOpenedFolder(null)
    setSearch('')
    setSelectedFolder('')
    await fetchBuckets()
    setDeleting(false)
  }

  function formatFileSize(size) {
    if (!size) return '0 KB'

    return size < 1024 * 1024
      ? `${(size / 1024).toFixed(1)} KB`
      : `${(size / (1024 * 1024)).toFixed(2)} MB`
  }

  function getFolderName(folderId) {
    return allFolders.find(f => f.id === folderId)?.name || '-'
  }

  const currentFolders = allFolders.filter(
    f => f.bucket_id === active
  )

  const filteredFolders = currentFolders.filter(f =>
    f.name.toLowerCase().includes(search.toLowerCase())
  )

  const currentFiles = files.filter(f =>
    currentFolders.some(folder => folder.id === f.folder_id)
  )

  const filteredFiles = currentFiles.filter(file => {
    const nameMatch = file.name.toLowerCase().includes(search.toLowerCase())
    const folderMatch = openedFolder
      ? file.folder_id === openedFolder.id
      : true

    return nameMatch && folderMatch
  })

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">☁</div>
          <div>
            <h2>CloudStore</h2>
            <span>UNIVERSITY STORAGE</span>
          </div>
        </div>

        <div className="menu-label">PENYIMPANAN</div>

        <div className="bucket-list">
          {buckets.map(bucket => (
            <div
              key={bucket.id}
              style={{ display: 'flex', alignItems: 'center', gap: '5px' }}
            >
              <button
                className={`bucket-item ${active === bucket.id ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => {
                  setActive(bucket.id)
                  setSearch('')
                  setSelectedFolder('')
                  setOpenedFolder(null)
                }}
              >
                <span>▣</span>
                {bucket.name}
              </button>

              <button
                onClick={() => deleteBucket(bucket)}
                disabled={deleting}
                title="Hapus bucket"
                style={{
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: '#d9534f',
                  padding: '8px'
                }}
              >
                🗑
              </button>
            </div>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="storage-icon">☁</div>
          <strong>Cloud Storage</strong>
          <p>Kelola dokumen akademik dalam satu tempat.</p>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <span className="breadcrumb">Cloud Storage / </span>
            <strong>{currentBucket?.name || 'Pilih Bucket'}</strong>
            {openedFolder && <span> / {openedFolder.name}</span>}
          </div>
        </header>

        <section className="content">
          <div className="welcome">
            <div>
              <span className="tag">CLOUD STORAGE SYSTEM</span>
              <h1>Bucket Storage</h1>
              <p>Kelola dan organisasikan dokumen akademik dengan mudah.</p>
            </div>
            <div className="cloud-art">☁</div>
          </div>

          <div className="stats">
            <div className="stat-card">
              <span>Total Bucket</span>
              <h2>{buckets.length}</h2>
              <small>Tempat penyimpanan</small>
            </div>

            <div className="stat-card">
              <span>Total Folder</span>
              <h2>{allFolders.length}</h2>
              <small>Folder tersedia</small>
            </div>

            <div className="stat-card">
              <span>Total File</span>
              <h2>{files.length}</h2>
              <small>Dokumen tersimpan</small>
            </div>
          </div>

          <div className="section-heading">
            <div>
              <h2>Isi Penyimpanan</h2>
              <p>
                {openedFolder
                  ? `Isi folder ${openedFolder.name}`
                  : 'Kelola folder dan dokumen dalam bucket.'}
              </p>
            </div>

            <div className="actions">
              <input
                type="text"
                placeholder="Cari folder atau nama file..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />

              <select
                value={selectedFolder}
                onChange={e => setSelectedFolder(e.target.value)}
              >
                <option value="">Pilih Folder Tujuan</option>
                {currentBucket?.folders?.map(folder => (
                  <option key={folder} value={folder}>{folder}</option>
                ))}
              </select>

              <label className="upload-button">
                {uploading ? 'Mengunggah...' : '↑ Unggah File'}
                <input
                  type="file"
                  accept=".pdf,.docx,.xlsx,.jpg,.jpeg"
                  onChange={uploadFile}
                  disabled={uploading}
                  hidden
                />
              </label>
            </div>
          </div>

          {openedFolder ? (
            <div style={{ marginBottom: '20px' }}>
              <button
                onClick={() => {
                  setOpenedFolder(null)
                  setSearch('')
                }}
                style={{
                  padding: '10px 18px',
                  border: 'none',
                  borderRadius: '8px',
                  background: '#168b75',
                  color: 'white',
                  cursor: 'pointer'
                }}
              >
                ← Kembali ke Semua Folder
              </button>
            </div>
          ) : (
            <div className="folder-container">
              {filteredFolders.map(folder => (
                <div
                  className="folder-card"
                  key={folder.id}
                  onClick={() => {
                    setOpenedFolder(folder)
                    setSearch('')
                  }}
                  style={{ cursor: 'pointer' }}
                  title="Klik untuk membuka folder"
                >
                  <div className="folder-icon">📁</div>
                  <strong>{folder.name}</strong>
                  <span>Folder</span>
                </div>
              ))}
            </div>
          )}

          <div className="file-section">
            <h2>Daftar File</h2>
            <p>
              {openedFolder
                ? `Dokumen dalam folder ${openedFolder.name}.`
                : 'Dokumen yang tersimpan dalam bucket ini.'}
            </p>

            {filteredFiles.length > 0 ? (
              <div className="file-list">
                {filteredFiles.map(file => (
                  <div className="file-item" key={file.id}>
                    <div
                      className="file-icon"
                      onClick={() => openFile(file)}
                      style={{ cursor: 'pointer' }}
                    >
                      📄
                    </div>

                    <div
                      className="file-info"
                      onClick={() => openFile(file)}
                      style={{ cursor: 'pointer' }}
                    >
                      <strong>{file.name}</strong>
                      <span>Folder: {getFolderName(file.folder_id)}</span>
                    </div>

                    <span className="file-size">
                      {formatFileSize(file.file_size)}
                    </span>

                    <button
                      onClick={() => deleteFile(file)}
                      disabled={deleting}
                      title="Hapus file"
                      style={{
                        border: 'none',
                        background: '#fff0f0',
                        color: '#d9534f',
                        padding: '9px 12px',
                        borderRadius: '8px',
                        cursor: 'pointer'
                      }}
                    >
                      🗑
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty">
                <div>📂</div>
                <h3>File tidak ditemukan</h3>
                <p>Belum ada file yang sesuai dengan pencarian.</p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}

export default App