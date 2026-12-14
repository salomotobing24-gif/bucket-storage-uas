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
  const [uploading, setUploading] = useState(false)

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
      alert('Gagal mengambil data file: ' + fileError.message)
      return
    }

    const formattedBuckets = bucketData.map(bucket => ({
      ...bucket,
      folders: folderData
        .filter(folder => folder.bucket_id === bucket.id)
        .map(folder => folder.name)
    }))

    setBuckets(formattedBuckets)
    setAllFolders(folderData)
    setFiles(fileData || [])

    if (formattedBuckets.length > 0) {
      setActive(current => current || formattedBuckets[0].id)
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

    const folder = allFolders.find(
      item =>
        item.bucket_id === currentBucket.id &&
        item.name === selectedFolder
    )

    if (!folder) {
      alert('Folder tidak ditemukan di database.')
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
      alert('Gagal menyimpan data file: ' + insertError.message)
    } else {
      alert('File berhasil diunggah!')
      await fetchBuckets()
    }

    setUploading(false)
    event.target.value = ''
  }

  const currentFolderIds = allFolders
    .filter(folder => folder.bucket_id === active)
    .map(folder => folder.id)

  const currentFiles = files.filter(file =>
    currentFolderIds.includes(file.folder_id)
  )

  const filteredFolders = currentBucket?.folders.filter(folder =>
    folder.toLowerCase().includes(search.toLowerCase())
  ) || []

  const filteredFiles = currentFiles.filter(file =>
    file.name.toLowerCase().includes(search.toLowerCase())
  )

  function formatFileSize(size) {
    if (!size) return '0 KB'

    return size < 1024 * 1024
      ? `${(size / 1024).toFixed(1)} KB`
      : `${(size / (1024 * 1024)).toFixed(2)} MB`
  }

  function getFolderName(folderId) {
    return allFolders.find(folder => folder.id === folderId)?.name || '-'
  }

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
            <button
              key={bucket.id}
              className={`bucket-item ${active === bucket.id ? 'active' : ''}`}
              onClick={() => {
                setActive(bucket.id)
                setSearch('')
                setSelectedFolder('')
              }}
            >
              <span>▣</span>
              {bucket.name}
            </button>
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
              <p>Kelola folder dan dokumen dalam bucket.</p>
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
                {currentBucket?.folders.map(folder => (
                  <option key={folder} value={folder}>
                    {folder}
                  </option>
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

          {!search && (
            <div className="folder-container">
              {filteredFolders.map(folder => (
                <div className="folder-card" key={folder}>
                  <div className="folder-icon">📁</div>
                  <strong>{folder}</strong>
                  <span>Folder</span>
                </div>
              ))}
            </div>
          )}

          {search && filteredFolders.length > 0 && (
            <div className="folder-container">
              {filteredFolders.map(folder => (
                <div className="folder-card" key={folder}>
                  <div className="folder-icon">📁</div>
                  <strong>{folder}</strong>
                  <span>Folder</span>
                </div>
              ))}
            </div>
          )}

          <div className="file-section">
            <h2>Daftar File</h2>
            <p>Dokumen yang tersimpan dalam bucket ini.</p>

            {filteredFiles.length > 0 ? (
              <div className="file-list">
                {filteredFiles.map(file => (
                  <div className="file-item" key={file.id}>
                    <div className="file-icon">📄</div>

                    <div className="file-info">
                      <strong>{file.name}</strong>
                      <span>
                        Folder: {getFolderName(file.folder_id)}
                      </span>
                    </div>

                    <span className="file-size">
                      {formatFileSize(file.file_size)}
                    </span>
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