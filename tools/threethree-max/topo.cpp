// Process increasing tile counts so an improved path to the same cleared map is expanded only once.
#define EXACT_LIBRARY
#include "exact.cpp"
struct Chunk {
    Mask near;
    short atk=0,def=0,ky=0,kr=0,pots=0,gold=0;
};
Chunk chunks[18][256];
int slots=0,maxSlots=0,cap=0,cutAt=0,capUpper=0;
vector<unordered_map<Mask,short,Hash>> queueBySize;
Mask target;
bool restrictTarget=false;
struct Prev{Mask prior;vector<int> edge;};
unordered_map<Mask,Prev,Hash> parents;
Mask expanding;
void initChunks(){
    for(int j=0;j<18;j++)for(int bits=1;bits<256;bits++){
        int k=8*j+__builtin_ctz(bits);
        auto c=chunks[j][bits&(bits-1)];
        if(k<n){
            c.near.add(nb[k]);int t=typ[k];
            c.atk+=(t==35?5:t==27);c.def+=(t==36?5:t==28);
            c.ky+=(t==21)-(t==81);c.kr+=(t==23)-(t==83);c.pots+=t==31;c.gold+=t>=200;
        }
        chunks[j][bits]=c;
    }
}
State decode(const Mask&mask,int hp){
    State s;s.front=start;s.done=mask;
    for(int j=0;j<18;j++){
        auto&c=chunks[j][(mask.a[j/8]>>(8*(j%8)))&255];
        s.front.add(c.near);s.atk+=c.atk;s.def+=c.def;s.ky+=c.ky;s.kr+=c.kr;s.pots+=c.pots;s.money+=c.gold;
    }
    for(auto b:buys)if(b.threshold<=s.money){
        if(b.option==1)s.atk+=b.bonus;if(b.option==2)s.def+=b.bonus;if(b.option==3)s.ky+=1;
    }
    for(int w=0;w<3;w++)s.front.a[w]&=~mask.a[w];s.hp=hp;return s;
}
void enqueue(const State&s,int){
    if(restrictTarget)for(int w=0;w<3;w++)if(s.done.a[w]&~target.a[w])return;
    auto& bucket=queueBySize[s.done.count()];
    auto found=bucket.find(s.done);
    if(found!=bucket.end()){
        if(found->second>=s.hp){repeats++;return;}
        found->second=s.hp;
    }else{
        int ub=bound(s);if(ub<=incumbent){pruned++;return;}
        if(cap&&slots>=cap){capUpper=max(capUpper,ub);return;}
        bucket.emplace(s.done,s.hp);slots++;maxSlots=max(slots,maxSlots);
    }
    if(restrictTarget)parents[s.done]={expanding,pathNow};
}
int main(int argc,char**argv){
    if(argc<6)return 2;
    ifstream graph(argv[1]);cin.rdbuf(graph.rdbuf());load();setPolicy(argv[3]);prepare(argv[2]);initChunks();
    incumbent=stoi(argv[4]);int original=incumbent;dest=argv[5];split=argc>6?stoi(argv[6]):-1;
    cap=argc>7?stoi(argv[7]):0;
    if(argc>8){ifstream f(argv[8]);for(auto&x:target.a)f>>x;restrictTarget=true;}
    queueBySize.resize(n+1);
    for(int k=0;k<n;k++)for(int w=0;w<3;w++)hasItemNeighbor[k].a[w]=items.a[w]&nb[k].a[w];
    State init;init.front=start;collect(init);visitChild=enqueue;expanding=init.done;
    chain(init,init.front,canFund(init,nextBuy(init.money)-init.money),0);
    for(int count=0;count<=n;count++){
        auto&bucket=queueBySize[count];
        if(bucket.empty())continue;
        slots-=bucket.size();
        for(auto&[mask,hp]:bucket){
            State s=decode(mask,hp);
            if(bound(s)<=incumbent)continue;
            if(s.front.has(goal)&&s.money>=spent&&s.hp>incumbent){
                incumbent=s.hp;
                ofstream f(dest+".mask");for(auto x:mask.a)f<<x<<" ";f<<"\n";
                cerr<<"win "<<s.hp<<" "<<s.atk<<"/"<<s.def<<" cells "<<count<<"\n";
                if(restrictTarget){
                    vector<int> seq;Mask cur=mask;
                    while(!(cur==init.done)){
                        auto&p=parents.at(cur);seq.insert(seq.end(),p.edge.rbegin(),p.edge.rend());cur=p.prior;
                    }
                    reverse(seq.begin(),seq.end());ofstream out(dest);
                    out<<"{\"score\":"<<s.hp<<",\"policy\":\""<<policy<<"\",\"gates\":[";
                    for(size_t j=0;j<seq.size();j++)out<<(j?",":"")<<seq[j];out<<"]}\n";
                }
            }
            visits++;expanding=mask;chain(s,s.front,canFund(s,nextBuy(s.money)-s.money),1);
        }
        if(count%10==0)cerr<<"cells "<<count<<" size "<<bucket.size()<<" pending "<<slots<<" omitted "<<capUpper<<"\n";
        unordered_map<Mask,short,Hash>().swap(bucket);
    }
    int upper=max(incumbent,capUpper);
    cerr<<"topological "<<policy<<" split "<<split<<"/"<<branch<<" expanded "<<visits<<" best "<<incumbent<<" upper "<<upper<<" peak "<<maxSlots<<"\n";
    ofstream f(dest+".bounds.json");
    f<<"{\"policy\":\""<<policy<<"\",\"split\":"<<split<<",\"branches\":"<<branch<<",\"expanded\":"<<visits
     <<",\"pruned\":"<<pruned<<",\"dominated\":"<<repeats<<",\"initialIncumbent\":"<<original
     <<",\"incumbent\":"<<incumbent<<",\"upper\":"<<upper<<",\"pendingUpper\":"<<capUpper<<",\"peakStates\":"<<maxSlots<<"}\n";
    return 0;
}
